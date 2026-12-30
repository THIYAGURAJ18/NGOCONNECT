package com.ngoconnect.service;

import com.ngoconnect.dto.ProfileDto;
import com.ngoconnect.entity.User;
import com.ngoconnect.entity.UserProfile;
import com.ngoconnect.repository.UserProfileRepository;
import com.ngoconnect.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.regex.Pattern;

@Service
@RequiredArgsConstructor
@Slf4j
public class ProfileService {

    private static final Pattern IFSC_PATTERN = Pattern.compile("^[A-Z]{4}0[A-Z0-9]{6}$");
    private static final Pattern PAN_PATTERN = Pattern.compile("^[A-Z]{5}[0-9]{4}[A-Z]$");
    private static final Pattern ACCOUNT_NUM_PATTERN = Pattern.compile("^[0-9]{9,18}$");
    private static final Pattern GST_PATTERN = Pattern.compile("^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$");
    private static final Pattern PINCODE_PATTERN = Pattern.compile("^[0-9]{6}$");

    private final UserProfileRepository userProfileRepository;
    private final UserRepository userRepository;
    private final UserRoleSyncService userRoleSyncService;
    private final EncryptionService encryptionService;
    private final PasswordEncoder passwordEncoder;
    private final RazorpayService razorpayService;

    @Transactional(readOnly = true)
    public ProfileDto.ProfileResponse getMyProfile(User user) {
        UserProfile profile = userProfileRepository.findByUserId(user.getId()).orElse(null);
        return ProfileDto.ProfileResponse.from(user, profile);
    }

    @Transactional
    public ProfileDto.ProfileResponse updateLocation(User user, ProfileDto.LocationUpdateRequest req) {
        UserProfile profile = getOrCreateProfile(user);

        if (req.getPincode() != null && !req.getPincode().isBlank()) {
            String pin = req.getPincode().trim();
            if (!PINCODE_PATTERN.matcher(pin).matches()) {
                throw new IllegalArgumentException("Pincode must be a 6-digit number.");
            }
            profile.setPincode(pin);
        } else {
            profile.setPincode(null);
        }

        profile.setAddress(trimToNull(req.getAddress()));
        profile.setCity(trimToNull(req.getCity()));
        profile.setState(trimToNull(req.getState()));
        profile.setLatitude(req.getLatitude());
        profile.setLongitude(req.getLongitude());
        profile.setUpdatedAt(LocalDateTime.now());
        userProfileRepository.save(profile);

        // Keep User.city aligned with profile city
        if (profile.getCity() != null && !profile.getCity().equals(user.getCity())) {
            user.setCity(profile.getCity());
            userRepository.save(user);
            userRoleSyncService.syncUser(user);
        }

        log.info("Updated location profile for userId={}", user.getId());
        return ProfileDto.ProfileResponse.from(user, profile);
    }

    @Transactional
    public ProfileDto.ProfileResponse updateBankDetails(User user, ProfileDto.BankDetailsUpdateRequest req) {
        if (user.getRole() != User.Role.NGO && user.getRole() != User.Role.CONSUMER) {
            throw new IllegalArgumentException("Bank details are supported only for NGO and Care Center accounts.");
        }

        // Verify current password before changing bank/KYC details
        if (!passwordEncoder.matches(req.getCurrentPassword(), user.getPassword())) {
            throw new IllegalArgumentException("Current password is incorrect.");
        }

        String accountNumber = req.getAccountNumber().replaceAll("\\s+", "");
        String confirmAccountNumber = req.getConfirmAccountNumber().replaceAll("\\s+", "");
        if (!accountNumber.equals(confirmAccountNumber)) {
            throw new IllegalArgumentException("Account number and confirm account number do not match.");
        }
        if (!ACCOUNT_NUM_PATTERN.matcher(accountNumber).matches()) {
            throw new IllegalArgumentException("Account number must be 9 to 18 digits.");
        }

        String ifsc = req.getIfscCode().trim().toUpperCase();
        if (!IFSC_PATTERN.matcher(ifsc).matches()) {
            throw new IllegalArgumentException("Invalid IFSC code format (e.g., HDFC0001234).");
        }

        String pan = req.getPanNumber().trim().toUpperCase();
        if (!PAN_PATTERN.matcher(pan).matches()) {
            throw new IllegalArgumentException("Invalid PAN format (e.g., ABCDE1234F).");
        }

        String gst = trimToNull(req.getGstNumber());
        if (gst != null) {
            gst = gst.toUpperCase();
            if (!GST_PATTERN.matcher(gst).matches()) {
                throw new IllegalArgumentException("Invalid GST number format.");
            }
        }

        String businessType = req.getBusinessType().trim().toLowerCase();
        String stakeholderPan = trimToNull(req.getStakeholderPan());
        if (stakeholderPan != null) {
            stakeholderPan = stakeholderPan.toUpperCase();
            if (!PAN_PATTERN.matcher(stakeholderPan).matches()) {
                throw new IllegalArgumentException("Invalid stakeholder PAN format.");
            }
        }

        if (!"individual".equals(businessType)) {
            if (trimToNull(req.getStakeholderName()) == null) {
                throw new IllegalArgumentException("Stakeholder / authorized signatory name is required for non-individual accounts.");
            }
        }

        // Encrypt sensitive fields (throws clearly if ENCRYPTION_KEY env var is missing)
        String encAccount = encryptionService.encrypt(accountNumber);
        String encPan = encryptionService.encrypt(pan);
        String encGst = gst != null ? encryptionService.encrypt(gst) : null;
        String encStakeholderPan = stakeholderPan != null ? encryptionService.encrypt(stakeholderPan) : null;

        UserProfile profile = getOrCreateProfile(user);
        profile.setAccountHolderName(req.getAccountHolderName().trim());
        profile.setAccountNumberEncrypted(encAccount);
        profile.setAccountNumberLast4(EncryptionService.last4(accountNumber));
        profile.setIfscCode(ifsc);
        profile.setBusinessType(businessType);
        profile.setLegalBusinessName(req.getLegalBusinessName().trim());
        profile.setPanEncrypted(encPan);
        profile.setPanLast4(EncryptionService.last4(pan));
        profile.setGstEncrypted(encGst);
        profile.setGstLast4(gst != null ? EncryptionService.last4(gst) : null);
        profile.setStakeholderName(trimToNull(req.getStakeholderName()));
        profile.setStakeholderEmail(trimToNull(req.getStakeholderEmail()));
        profile.setStakeholderPanEncrypted(encStakeholderPan);
        profile.setStakeholderPanLast4(stakeholderPan != null ? EncryptionService.last4(stakeholderPan) : null);

        // Attempt Razorpay Route linked account creation via Composite Onboarding API
        RazorpayService.LinkedAccountResult routeResult = razorpayService.createRouteLinkedAccount(
                user, profile, accountNumber, pan, gst, stakeholderPan
        );
        profile.setRazorpayAccountId(routeResult.accountId());
        profile.setRazorpayAccountStatus(routeResult.status());
        profile.setRazorpayStatusMessage(routeResult.message());
        profile.setUpdatedAt(LocalDateTime.now());
        userProfileRepository.save(profile);

        // Log only non-sensitive metadata
        log.info("Updated encrypted bank/KYC profile for userId={}, accountLast4={}, routeStatus={}",
                user.getId(), profile.getAccountNumberLast4(), profile.getRazorpayAccountStatus());

        return ProfileDto.ProfileResponse.from(user, profile);
    }

    @Transactional
    public ProfileDto.ProfileResponse refreshRazorpayStatus(User user) {
        if (user.getRole() != User.Role.NGO && user.getRole() != User.Role.CONSUMER) {
            throw new IllegalArgumentException("Razorpay Route is available only for NGO and Care Center accounts.");
        }
        UserProfile profile = userProfileRepository.findByUserId(user.getId())
                .orElseThrow(() -> new IllegalStateException("Please save your bank & KYC details first."));

        RazorpayService.LinkedAccountResult result = razorpayService.fetchLinkedAccountStatus(profile.getRazorpayAccountId());
        profile.setRazorpayAccountStatus(result.status());
        profile.setRazorpayStatusMessage(result.message());
        profile.setUpdatedAt(LocalDateTime.now());
        userProfileRepository.save(profile);

        return ProfileDto.ProfileResponse.from(user, profile);
    }

    private UserProfile getOrCreateProfile(User user) {
        return userProfileRepository.findByUserId(user.getId()).orElseGet(() -> {
            UserProfile p = new UserProfile();
            p.setUser(user);
            p.setCity(user.getCity());
            p.setRazorpayAccountStatus("NOT_CONFIGURED");
            return p;
        });
    }

    private String trimToNull(String val) {
        if (val == null || val.isBlank()) return null;
        return val.trim();
    }
}
