package com.ngoconnect.entity;

import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import java.math.BigDecimal;
import java.time.LocalDateTime;

@Entity
@Table(name = "basic_needs")
@Data
@NoArgsConstructor
public class BasicNeed {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "care_center_id", nullable = false)
    private User careCenter;

    @Column(nullable = false)
    private String name;

    private String productKey; // Fixed catalog identifier

    @Column(nullable = false)
    private Integer quantityNeeded;

    @Column(nullable = false)
    private Integer quantityReceived = 0;

    private String unit = "unit";

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal pricePerUnit;

    private String tag; // e.g. "Most Needed", "Urgent"

    private String imagePath;

    @Column(updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    private LocalDateTime updatedAt = LocalDateTime.now();
}
