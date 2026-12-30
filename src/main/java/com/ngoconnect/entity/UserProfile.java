package com.ngoconnect.entity;

import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.LocalDateTime;

@Entity
@Table(name = "user_profiles")
@Data
@NoArgsConstructor
public class UserProfile {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    // ── Location Details (All Roles) ─────────────────────────
    @Column(length = 500)
    private String address;

    private String city;
    private String state;
    private String pincode;
    private Double latitude;
    private Double longitude;

    // ── Bank & KYC Details (NGO and CONSUMER only) ───────────
    // Account number and KYC identifiers are stored AES-256-GCM encrypted.
    private String accountHolderName;

    @Column(length = 512)
    private String accountNumberEncrypted;

    @Column(length = 4)
    private String accountNumberLast4;

    @Column(length = 20)
    private String ifscCode;

    // Razorpay Route KYC fields
    private String businessType;
    private String legalBusinessName;

    @Column(length = 512)
    private String panEncrypted;

    @Column(length = 4)
    private String panLast4;

    @Column(length = 512)
    private String gstEncrypted;

    @Column(length = 4)
    private String gstLast4;

    private String stakeholderName;
    private String stakeholderEmail;

    @Column(length = 512)
    private String stakeholderPanEncrypted;

    @Column(length = 4)
    private String stakeholderPanLast4;

    // ── Razorpay Route Linked Account ────────────────────────
    private String razorpayAccountId;
    private String razorpayAccountStatus = "NOT_CONFIGURED";

    @Column(length = 500)
    private String razorpayStatusMessage;

    private LocalDateTime updatedAt = LocalDateTime.now();
}
