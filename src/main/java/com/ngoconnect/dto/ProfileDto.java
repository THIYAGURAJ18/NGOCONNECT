package com.ngoconnect.dto;

import com.ngoconnect.entity.User;
import com.ngoconnect.entity.UserProfile;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

public class ProfileDto {

    @Data
    public static class LocationUpdateRequest {
        private String address;
        private String city;
        private String state;
        private String pincode;

        @DecimalMin(value = "-90.0", message = "Latitude must be between -90 and 90")
        @DecimalMax(value = "90.0", message = "Latitude must be between -90 and 90")
        private Double latitude;

        @DecimalMin(value = "-180.0", message = "Longitude must be between -180 and 180")
        @DecimalMax(value = "180.0", message = "Longitude must be between -180 and 180")
        private Double longitude;
    }

    @Data
    public static class BankDetailsUpdateRequest {
        @NotBlank(message = "Current password is required to update bank details")
        private String currentPassword;

        @NotBlank(message = "Account holder name is required")
        private String accountHolderName;

        @NotBlank(message = "Account number is required")
        private String accountNumber;

        @NotBlank(message = "Please re-enter the account number")
        private String confirmAccountNumber;

        @NotBlank(message = "IFSC code is required")
        private String ifscCode;

        @NotBlank(message = "Business type is required")
        private String businessType;

        @NotBlank(message = "Legal business / organization name is required")
        private String legalBusinessName;

        @NotBlank(message = "PAN number is required for Razorpay Route KYC")
        private String panNumber;

        private String gstNumber; // optional
        private String stakeholderName;
        private String stakeholderEmail;
        private String stakeholderPan;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ProfileResponse {
        private String name;
        private String email;
        private User.Role role;
        private String organizationName;
        private String phone;

        // Location (all roles)
        private String address;
        private String city;
        private String state;
        private String pincode;
        private Double latitude;
        private Double longitude;

        // Bank & KYC (masked only — never raw numbers)
        private boolean bankDetailsSupported;
        private boolean bankDetailsConfigured;
        private String accountHolderName;
        private String accountNumberMasked;
        private String ifscCode;
        private String businessType;
        private String legalBusinessName;
        private String panMasked;
        private String gstMasked;
        private String stakeholderName;
        private String stakeholderEmail;
        private String stakeholderPanMasked;

        // Razorpay Route status
        private String razorpayAccountId;
        private String razorpayAccountStatus;
        private String razorpayStatusMessage;
        private boolean donationsEnabled;

        public static ProfileResponse from(User user, UserProfile profile) {
            boolean isOrgRole = user.getRole() == User.Role.NGO || user.getRole() == User.Role.CONSUMER;
            String acctLast4 = profile != null ? profile.getAccountNumberLast4() : null;
            String panLast4 = profile != null ? profile.getPanLast4() : null;
            String gstLast4 = profile != null ? profile.getGstLast4() : null;
            String stkPanLast4 = profile != null ? profile.getStakeholderPanLast4() : null;
            String rzpStatus = profile != null && profile.getRazorpayAccountStatus() != null
                    ? profile.getRazorpayAccountStatus()
                    : "NOT_CONFIGURED";

            return ProfileResponse.builder()
                    .name(user.getName())
                    .email(user.getEmail())
                    .role(user.getRole())
                    .organizationName(user.getOrganizationName())
                    .phone(user.getPhone())
                    .address(profile != null ? profile.getAddress() : null)
                    .city(profile != null && profile.getCity() != null ? profile.getCity() : user.getCity())
                    .state(profile != null ? profile.getState() : null)
                    .pincode(profile != null ? profile.getPincode() : null)
                    .latitude(profile != null ? profile.getLatitude() : null)
                    .longitude(profile != null ? profile.getLongitude() : null)
                    .bankDetailsSupported(isOrgRole)
                    .bankDetailsConfigured(isOrgRole && acctLast4 != null && !acctLast4.isBlank())
                    .accountHolderName(isOrgRole && profile != null ? profile.getAccountHolderName() : null)
                    .accountNumberMasked(isOrgRole && acctLast4 != null ? "XXXX" + acctLast4 : null)
                    .ifscCode(isOrgRole && profile != null ? profile.getIfscCode() : null)
                    .businessType(isOrgRole && profile != null ? profile.getBusinessType() : null)
                    .legalBusinessName(isOrgRole && profile != null ? profile.getLegalBusinessName() : null)
                    .panMasked(isOrgRole && panLast4 != null ? "XXXXXX" + panLast4 : null)
                    .gstMasked(isOrgRole && gstLast4 != null ? "XXXXXXXXXXX" + gstLast4 : null)
                    .stakeholderName(isOrgRole && profile != null ? profile.getStakeholderName() : null)
                    .stakeholderEmail(isOrgRole && profile != null ? profile.getStakeholderEmail() : null)
                    .stakeholderPanMasked(isOrgRole && stkPanLast4 != null ? "XXXXXX" + stkPanLast4 : null)
                    .razorpayAccountId(isOrgRole && profile != null ? profile.getRazorpayAccountId() : null)
                    .razorpayAccountStatus(isOrgRole ? rzpStatus : null)
                    .razorpayStatusMessage(isOrgRole && profile != null ? profile.getRazorpayStatusMessage() : null)
                    .donationsEnabled(isOrgRole && "ACTIVATED".equalsIgnoreCase(rzpStatus))
                    .build();
        }
    }
}
