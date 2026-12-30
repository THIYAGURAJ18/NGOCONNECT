package com.ngoconnect.controller;

import com.ngoconnect.dto.ProfileDto;
import com.ngoconnect.entity.User;
import com.ngoconnect.service.AuthService;
import com.ngoconnect.service.ProfileService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.*;

/**
 * Self-service profile endpoints.
 * User identity is always resolved strictly from the authenticated session — never from client-supplied IDs.
 */
@RestController
@RequestMapping("/api/profile")
@RequiredArgsConstructor
public class ProfileController {

    private final ProfileService profileService;
    private final AuthService authService;

    @GetMapping("/me")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<ProfileDto.ProfileResponse> getMyProfile(
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        User user = authService.findByEmail(userDetails.getUsername());
        return ResponseEntity.ok(profileService.getMyProfile(user));
    }

    @PutMapping("/me/location")
    @PreAuthorize("isAuthenticated()")
    public ResponseEntity<ProfileDto.ProfileResponse> updateLocation(
            @Valid @RequestBody ProfileDto.LocationUpdateRequest request,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        User user = authService.findByEmail(userDetails.getUsername());
        return ResponseEntity.ok(profileService.updateLocation(user, request));
    }

    @PutMapping("/me/bank")
    @PreAuthorize("hasAnyRole('NGO', 'CONSUMER')")
    public ResponseEntity<ProfileDto.ProfileResponse> updateBankDetails(
            @Valid @RequestBody ProfileDto.BankDetailsUpdateRequest request,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        User user = authService.findByEmail(userDetails.getUsername());
        return ResponseEntity.ok(profileService.updateBankDetails(user, request));
    }

    @PostMapping("/me/razorpay/refresh")
    @PreAuthorize("hasAnyRole('NGO', 'CONSUMER')")
    public ResponseEntity<ProfileDto.ProfileResponse> refreshRazorpayStatus(
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        User user = authService.findByEmail(userDetails.getUsername());
        return ResponseEntity.ok(profileService.refreshRazorpayStatus(user));
    }
}
