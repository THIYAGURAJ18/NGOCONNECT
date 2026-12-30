package com.ngoconnect.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.ngoconnect.dto.RazorpayDto;
import com.ngoconnect.entity.Campaign;
import com.ngoconnect.entity.Donation;
import com.ngoconnect.entity.User;
import com.ngoconnect.entity.UserProfile;
import com.ngoconnect.exception.ResourceNotFoundException;
import com.ngoconnect.repository.CampaignRepository;
import com.ngoconnect.repository.DonationRepository;
import com.ngoconnect.repository.UserProfileRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class RazorpayService {

    private final CampaignRepository campaignRepository;
    private final DonationRepository donationRepository;
    private final UserProfileRepository userProfileRepository;
    private final ObjectMapper objectMapper;

    @Value("${razorpay.key.id:}")
    private String keyId;

    @Value("${razorpay.key.secret:}")
    private String keySecret;

    @Value("${razorpay.currency:INR}")
    private String currency;

    @Value("${razorpay.company.name:Smart Donation & NGO Connect}")
    private String companyName;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    public record LinkedAccountResult(String accountId, String status, String message) {}

    /**
     * Returns true only when real Razorpay API keys are provided via environment variables.
     */
    public boolean isConfigured() {
        return keyId != null && keyId.startsWith("rzp_") && !keyId.contains("placeholder")
                && keySecret != null && !keySecret.isBlank() && !keySecret.contains("placeholder");
    }

    public boolean isTestMode() {
        return keyId != null && keyId.startsWith("rzp_test_");
    }

    public RazorpayDto.ConfigResponse getConfig() {
        return RazorpayDto.ConfigResponse.builder()
                .keyId(isConfigured() ? keyId : null)
                .companyName(companyName)
                .currency(currency)
                .isConfigured(isConfigured())
                .build();
    }

    /**
     * Creates a Razorpay Route Linked Account + bank settlement account via the
     * Composite Onboarding API (POST /v2/accounts).
     * Never logs account numbers, PAN, GST, or secrets.
     */
    public LinkedAccountResult createRouteLinkedAccount(
            User user,
            UserProfile profile,
            String rawAccountNumber,
            String rawPan,
            String rawGst,
            String rawStakeholderPan
    ) {
        if (!isConfigured()) {
            return new LinkedAccountResult(
                    profile.getRazorpayAccountId(),
                    "PENDING_KEYS",
                    "Razorpay API keys are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (test mode) to create the linked account."
            );
        }

        try {
            Map<String, Object> payload = new LinkedHashMap<>();
            payload.put("email", user.getEmail());
            payload.put("phone", normalizeIndianPhone(user.getPhone()));
            payload.put("type", "route");
            payload.put("reference_id", "ngoconnect_user_" + user.getId());
            payload.put("legal_business_name", profile.getLegalBusinessName());
            payload.put("customer_facing_business_name",
                    user.getOrganizationName() != null && !user.getOrganizationName().isBlank()
                            ? user.getOrganizationName()
                            : profile.getLegalBusinessName());
            payload.put("business_type", profile.getBusinessType());
            payload.put("contact_name", profile.getAccountHolderName());

            Map<String, Object> registeredAddress = new LinkedHashMap<>();
            registeredAddress.put("street1", fallback(profile.getAddress(), "Address Pending"));
            registeredAddress.put("city", fallback(profile.getCity(), fallback(user.getCity(), "Chennai")));
            registeredAddress.put("state", fallback(profile.getState(), "TAMIL NADU").toUpperCase());
            registeredAddress.put("postal_code", fallback(profile.getPincode(), "600001"));
            registeredAddress.put("country", "IN");

            Map<String, Object> profileObj = new LinkedHashMap<>();
            profileObj.put("category", "not_for_profit");
            profileObj.put("subcategory", "charity");
            profileObj.put("addresses", Map.of("registered", registeredAddress));
            payload.put("profile", profileObj);

            Map<String, Object> legalInfo = new LinkedHashMap<>();
            if (rawPan != null && !rawPan.isBlank()) {
                legalInfo.put("pan", rawPan.trim().toUpperCase());
            }
            if (rawGst != null && !rawGst.isBlank()) {
                legalInfo.put("gst", rawGst.trim().toUpperCase());
            }
            if (!legalInfo.isEmpty()) {
                payload.put("legal_info", legalInfo);
            }

            if (!"individual".equalsIgnoreCase(profile.getBusinessType())) {
                Map<String, Object> stakeholder = new LinkedHashMap<>();
                stakeholder.put("name", fallback(profile.getStakeholderName(), profile.getAccountHolderName()));
                stakeholder.put("email", fallback(profile.getStakeholderEmail(), user.getEmail()));
                stakeholder.put("phone", Map.of("primary", normalizeIndianPhone(user.getPhone())));
                if (rawStakeholderPan != null && !rawStakeholderPan.isBlank()) {
                    stakeholder.put("kyc", Map.of("pan", rawStakeholderPan.trim().toUpperCase()));
                } else if (rawPan != null && !rawPan.isBlank()) {
                    stakeholder.put("kyc", Map.of("pan", rawPan.trim().toUpperCase()));
                }
                stakeholder.put("addresses", Map.of("residential", Map.of(
                        "street", fallback(profile.getAddress(), "Address Pending"),
                        "city", fallback(profile.getCity(), fallback(user.getCity(), "Chennai")),
                        "state", fallback(profile.getState(), "TAMIL NADU").toUpperCase(),
                        "postal_code", fallback(profile.getPincode(), "600001"),
                        "country", "IN"
                )));
                payload.put("stakeholders", List.of(stakeholder));
            }

            Map<String, Object> bankAccount = new LinkedHashMap<>();
            bankAccount.put("name", profile.getAccountHolderName());
            bankAccount.put("account_number", rawAccountNumber.trim());
            bankAccount.put("ifsc", profile.getIfscCode().trim().toUpperCase());

            payload.put("settlement_accounts", List.of(Map.of(
                    "method", "bank_account",
                    "bank_account", bankAccount
            )));

            String jsonBody = objectMapper.writeValueAsString(payload);
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.razorpay.com/v2/accounts"))
                    .header("Authorization", buildBasicAuthHeader())
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(20))
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());

            if (response.statusCode() == 200 || response.statusCode() == 201) {
                JsonNode root = objectMapper.readTree(response.body());
                String accountId = root.path("id").asText(null);
                String status = root.path("status").asText("created").toUpperCase();
                log.info("Created Razorpay Route linked account for userId={}, accountId={}, status={}",
                        user.getId(), accountId, status);
                return new LinkedAccountResult(
                        accountId,
                        status,
                        "ACTIVATED".equals(status)
                                ? "Linked account is active and ready to receive campaign donations."
                                : "Linked account created (status: " + status + "). Donations remain disabled until Razorpay activates the account."
                );
            } else {
                String errorDesc = extractRazorpayError(response.body());
                log.error("Razorpay Route linked account creation failed for userId={}, httpStatus={}, reason={}",
                        user.getId(), response.statusCode(), errorDesc);
                return new LinkedAccountResult(
                        profile.getRazorpayAccountId(),
                        "FAILED",
                        "Razorpay Route rejected account setup: " + errorDesc
                );
            }
        } catch (Exception e) {
            log.error("Error calling Razorpay Route API for userId={}: {}", user.getId(), e.getMessage());
            return new LinkedAccountResult(
                    profile.getRazorpayAccountId(),
                    "FAILED",
                    "Unable to reach Razorpay Route API. Please verify your network and API keys."
            );
        }
    }

    /**
     * Fetches the current activation status of a linked account from Razorpay Route.
     */
    public LinkedAccountResult fetchLinkedAccountStatus(String accountId) {
        if (!isConfigured()) {
            throw new IllegalStateException("Razorpay API keys are not configured.");
        }
        if (accountId == null || accountId.isBlank()) {
            throw new IllegalStateException("No Razorpay Route linked account exists yet.");
        }

        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.razorpay.com/v2/accounts/" + accountId.trim()))
                    .header("Authorization", buildBasicAuthHeader())
                    .timeout(Duration.ofSeconds(15))
                    .GET()
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 200) {
                JsonNode root = objectMapper.readTree(response.body());
                String status = root.path("status").asText("created").toUpperCase();
                log.info("Refreshed Razorpay Route status for accountId={}, status={}", accountId, status);
                return new LinkedAccountResult(
                        accountId,
                        status,
                        "ACTIVATED".equals(status)
                                ? "Linked account is active and ready to receive campaign donations."
                                : "Current Razorpay Route status: " + status + ". Donations remain disabled until activated."
                );
            }
            String errorDesc = extractRazorpayError(response.body());
            throw new IllegalStateException("Failed to fetch Razorpay account status: " + errorDesc);
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            throw new IllegalStateException("Error contacting Razorpay Route API: " + e.getMessage());
        }
    }

    /**
     * Creates a Razorpay Order with a Route transfer to the campaign owner's activated linked account.
     * The recipient linked account is always resolved on the server from the campaign entity.
     * Never falls back to mock orders.
     */
    @Transactional(readOnly = true)
    public RazorpayDto.CreateOrderResponse createOrder(RazorpayDto.CreateOrderRequest req, User contributor) {
        if (!isConfigured()) {
            throw new IllegalStateException(
                    "Razorpay payment gateway is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (test mode)."
            );
        }
        if (req.getCampaignId() == null) {
            throw new IllegalArgumentException("Campaign ID is required.");
        }
        Campaign campaign = campaignRepository.findById(req.getCampaignId())
                .orElseThrow(() -> new ResourceNotFoundException("Campaign not found: " + req.getCampaignId()));

        if (!campaign.isActive()) {
            throw new IllegalStateException("This emergency relief / campaign has concluded.");
        }
        if (req.getAmount() == null || req.getAmount().compareTo(BigDecimal.ONE) < 0) {
            throw new IllegalArgumentException("Donation amount must be at least ₹1");
        }

        // Look up recipient strictly from the campaign on the server
        User recipient = campaign.getCreatedBy();
        if (recipient == null) {
            throw new IllegalStateException("Campaign does not have a valid recipient organization.");
        }
        UserProfile recipientProfile = userProfileRepository.findByUserId(recipient.getId()).orElse(null);
        String disabledReason = CampaignService.getRouteDisabledReason(recipientProfile);
        if (disabledReason != null) {
            throw new IllegalStateException(disabledReason);
        }

        long amountInPaise = req.getAmount().multiply(BigDecimal.valueOf(100)).longValueExact();

        try {
            Map<String, Object> transfer = new LinkedHashMap<>();
            transfer.put("account", recipientProfile.getRazorpayAccountId());
            transfer.put("amount", amountInPaise);
            transfer.put("currency", "INR");
            transfer.put("on_hold", false);
            transfer.put("notes", Map.of(
                    "campaignId", String.valueOf(campaign.getId()),
                    "campaignTitle", campaign.getTitle()
            ));

            Map<String, Object> orderPayload = new LinkedHashMap<>();
            orderPayload.put("amount", amountInPaise);
            orderPayload.put("currency", "INR");
            orderPayload.put("receipt", "rcpt_" + System.currentTimeMillis());
            orderPayload.put("partial_payment", false);
            orderPayload.put("notes", Map.of(
                    "campaignId", String.valueOf(campaign.getId()),
                    "campaignTitle", campaign.getTitle(),
                    "donorName", fallback(req.getDonorName(), "Contributor")
            ));
            orderPayload.put("transfers", List.of(transfer));

            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://api.razorpay.com/v1/orders"))
                    .header("Authorization", buildBasicAuthHeader())
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(15))
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(orderPayload)))
                    .build();

            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());

            if (response.statusCode() != 200 && response.statusCode() != 201) {
                String errorDesc = extractRazorpayError(response.body());
                log.error("Razorpay order creation failed for campaignId={}, status={}, reason={}",
                        campaign.getId(), response.statusCode(), errorDesc);
                throw new IllegalStateException("Failed to create Razorpay Route order: " + errorDesc);
            }

            JsonNode root = objectMapper.readTree(response.body());
            String orderId = root.path("id").asText();
            log.info("Razorpay Route order created: orderId={}, campaignId={}", orderId, campaign.getId());

            String donorName = fallback(req.getDonorName(), contributor != null ? contributor.getName() : "Kind Donor");
            String donorEmail = fallback(req.getDonorEmail(), contributor != null ? contributor.getEmail() : "donor@example.com");

            return RazorpayDto.CreateOrderResponse.builder()
                    .orderId(orderId)
                    .keyId(keyId)
                    .amountInPaise(amountInPaise)
                    .amount(req.getAmount())
                    .currency("INR")
                    .campaignTitle(campaign.getTitle())
                    .donorName(donorName)
                    .donorEmail(donorEmail)
                    .donorPhone(fallback(req.getDonorPhone(), "9876543210"))
                    .isTestMode(isTestMode())
                    .companyName(companyName)
                    .build();
        } catch (IllegalStateException e) {
            throw e;
        } catch (Exception e) {
            log.error("Exception creating Razorpay Route order for campaignId={}: {}", campaign.getId(), e.getMessage());
            throw new IllegalStateException("Unable to create Razorpay order right now. Please try again.");
        }
    }

    /**
     * Always verifies the HMAC-SHA256 payment signature on the server before marking
     * a donation successful. Never falls back to mock success.
     */
    @Transactional
    public RazorpayDto.PaymentVerificationResponse verifyAndRecordDonation(
            RazorpayDto.VerifyPaymentRequest req, User contributor
    ) {
        if (!isConfigured()) {
            throw new IllegalStateException("Razorpay payment gateway is not configured.");
        }
        if (req.getCampaignId() == null) {
            throw new IllegalArgumentException("Campaign ID is required.");
        }
        if (req.getAmount() == null || req.getAmount().compareTo(BigDecimal.ONE) < 0) {
            throw new IllegalArgumentException("Valid donation amount is required.");
        }
        if (req.getRazorpayOrderId() == null || req.getRazorpayOrderId().isBlank()
                || req.getRazorpayPaymentId() == null || req.getRazorpayPaymentId().isBlank()
                || req.getRazorpaySignature() == null || req.getRazorpaySignature().isBlank()) {
            throw new IllegalArgumentException("Missing Razorpay payment verification parameters.");
        }

        Campaign campaign = campaignRepository.findById(req.getCampaignId())
                .orElseThrow(() -> new ResourceNotFoundException("Campaign not found: " + req.getCampaignId()));

        UserProfile recipientProfile = userProfileRepository.findByUserId(campaign.getCreatedBy().getId()).orElse(null);
        String disabledReason = CampaignService.getRouteDisabledReason(recipientProfile);
        if (disabledReason != null) {
            throw new IllegalStateException(disabledReason);
        }

        boolean valid = verifySignature(
                req.getRazorpayOrderId(),
                req.getRazorpayPaymentId(),
                req.getRazorpaySignature(),
                keySecret
        );
        if (!valid) {
            log.error("Razorpay signature verification failed for orderId={}", req.getRazorpayOrderId());
            throw new IllegalArgumentException("Razorpay payment signature verification failed. Untrusted payment.");
        }

        Donation donation = new Donation();
        donation.setCampaign(campaign);
        donation.setContributor(contributor != null ? contributor : campaign.getCreatedBy());
        donation.setAmount(req.getAmount());
        donation.setNote(req.getNote());
        donation.setRazorpayOrderId(req.getRazorpayOrderId());
        donation.setRazorpayPaymentId(req.getRazorpayPaymentId());
        donation.setRazorpaySignature(req.getRazorpaySignature());
        donation.setMockPaymentRef(req.getRazorpayPaymentId());
        donation.setPaymentStatus(Donation.PaymentStatus.SUCCESS);
        donationRepository.save(donation);

        campaign.setRaisedAmount(campaign.getRaisedAmount().add(req.getAmount()));
        if (campaign.getTargetAmount() != null && campaign.getRaisedAmount().compareTo(campaign.getTargetAmount()) >= 0) {
            campaign.setActive(false);
        }
        campaignRepository.save(campaign);

        int pointsAwarded = 0;
        if (contributor != null) {
            pointsAwarded = Math.max(20, req.getAmount().divide(BigDecimal.valueOf(10), java.math.RoundingMode.HALF_UP).intValue());
        }

        log.info("Verified Razorpay payment paymentId={} for campaignId={}", req.getRazorpayPaymentId(), campaign.getId());

        return RazorpayDto.PaymentVerificationResponse.builder()
                .success(true)
                .message("Donation of ₹" + req.getAmount() + " verified and transferred via Razorpay Route!")
                .paymentId(req.getRazorpayPaymentId())
                .orderId(req.getRazorpayOrderId())
                .campaignId(campaign.getId())
                .raisedAmount(campaign.getRaisedAmount())
                .targetAmount(campaign.getTargetAmount())
                .pointsAwarded(pointsAwarded)
                .build();
    }

    private boolean verifySignature(String orderId, String paymentId, String signature, String secret) {
        try {
            String data = orderId + "|" + paymentId;
            Mac sha256Hmac = Mac.getInstance("HmacSHA256");
            SecretKeySpec secretKey = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
            sha256Hmac.init(secretKey);
            byte[] hash = sha256Hmac.doFinal(data.getBytes(StandardCharsets.UTF_8));

            StringBuilder hexString = new StringBuilder(hash.length * 2);
            for (byte b : hash) {
                String hex = Integer.toHexString(0xff & b);
                if (hex.length() == 1) hexString.append('0');
                hexString.append(hex);
            }
            return MessageDigest.isEqual(
                    hexString.toString().getBytes(StandardCharsets.UTF_8),
                    signature.trim().toLowerCase().getBytes(StandardCharsets.UTF_8)
            );
        } catch (Exception e) {
            log.error("Error calculating HMAC signature: {}", e.getMessage());
            return false;
        }
    }

    private String buildBasicAuthHeader() {
        String authStr = keyId + ":" + keySecret;
        return "Basic " + Base64.getEncoder().encodeToString(authStr.getBytes(StandardCharsets.UTF_8));
    }

    private String extractRazorpayError(String responseBody) {
        try {
            JsonNode root = objectMapper.readTree(responseBody);
            String desc = root.path("error").path("description").asText("");
            if (!desc.isBlank()) return desc;
        } catch (Exception ignored) {}
        return "Unexpected error from Razorpay API";
    }

    private String normalizeIndianPhone(String phone) {
        if (phone == null) return "9000090000";
        String digits = phone.replaceAll("\\D", "");
        if (digits.length() > 10) digits = digits.substring(digits.length() - 10);
        return digits.length() == 10 ? digits : "9000090000";
    }

    private String fallback(String value, String defaultValue) {
        return (value != null && !value.isBlank()) ? value.trim() : defaultValue;
    }
}
