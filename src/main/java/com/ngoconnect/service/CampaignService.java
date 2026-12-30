package com.ngoconnect.service;

import com.ngoconnect.dto.CampaignDto;
import com.ngoconnect.entity.Campaign;
import com.ngoconnect.entity.User;
import com.ngoconnect.entity.UserProfile;
import com.ngoconnect.exception.ResourceNotFoundException;
import com.ngoconnect.repository.CampaignRepository;
import com.ngoconnect.repository.UserProfileRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CampaignService {

    private final CampaignRepository campaignRepository;
    private final UserProfileRepository userProfileRepository;

    @Transactional
    public CampaignDto.Response create(CampaignDto.CreateRequest req, User creator) {
        if (creator.getRole() == User.Role.NGO && !creator.isVerified()) {
            throw new IllegalStateException("NGO must be verified by admin before creating campaigns");
        }

        Campaign campaign = new Campaign();
        campaign.setCreatedBy(creator);
        campaign.setTitle(req.getTitle());
        campaign.setDescription(req.getDescription());
        campaign.setTargetAmount(req.getTargetAmount());
        campaign.setCity(req.getCity());
        if (req.getDeadline() != null && !req.getDeadline().isBlank()) {
            campaign.setDeadline(LocalDateTime.parse(req.getDeadline() + "T00:00:00"));
        }
        return toResponseWithRouteStatus(campaignRepository.save(campaign));
    }

    public List<CampaignDto.Response> getAll() {
        return campaignRepository.findByActiveOrderByCreatedAtDesc(true)
            .stream().map(this::toResponseWithRouteStatus).collect(Collectors.toList());
    }

    public CampaignDto.Response getById(Long id) {
        return toResponseWithRouteStatus(findEntityById(id));
    }

    public List<CampaignDto.Response> getMyCampaigns(User user) {
        return campaignRepository.findByCreatedByOrderByCreatedAtDesc(user)
            .stream().map(this::toResponseWithRouteStatus).collect(Collectors.toList());
    }

    /**
     * Direct mock donations are disabled. All campaign donations must go through
     * Razorpay Route (/api/payment/create-order and /api/payment/verify).
     */
    @Transactional
    public CampaignDto.Response donate(Long campaignId, CampaignDto.DonateRequest req, User contributor) {
        throw new IllegalStateException(
            "Direct mock donations are disabled. Please donate using Razorpay Route checkout."
        );
    }

    public Campaign findEntityById(Long id) {
        return campaignRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Campaign not found: " + id));
    }

    private CampaignDto.Response toResponseWithRouteStatus(Campaign c) {
        User recipient = c.getCreatedBy();
        if (recipient == null) {
            return CampaignDto.Response.from(c, false, "Campaign has no recipient account.");
        }
        UserProfile profile = userProfileRepository.findByUserId(recipient.getId()).orElse(null);
        String disabledReason = getRouteDisabledReason(profile);
        return CampaignDto.Response.from(c, disabledReason == null, disabledReason);
    }

    public static String getRouteDisabledReason(UserProfile profile) {
        if (profile == null || profile.getRazorpayAccountId() == null || profile.getRazorpayAccountId().isBlank()) {
            return "Donations are disabled because the organization has not completed Razorpay Route bank & KYC setup.";
        }
        String status = profile.getRazorpayAccountStatus();
        if (!"ACTIVATED".equalsIgnoreCase(status)) {
            return "Donations are disabled until the organization's Razorpay Route account is activated (current status: "
                    + (status != null ? status : "NOT_CONFIGURED") + ").";
        }
        return null;
    }
}
