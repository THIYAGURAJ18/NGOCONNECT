package com.ngoconnect.controller;

import com.ngoconnect.entity.BasicNeed;
import com.ngoconnect.entity.User;
import com.ngoconnect.exception.ResourceNotFoundException;
import com.ngoconnect.repository.BasicNeedRepository;
import com.ngoconnect.repository.UserRepository;
import com.ngoconnect.service.AuthService;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/basic-needs")
@RequiredArgsConstructor
public class BasicNeedController {

    private final BasicNeedRepository basicNeedRepository;
    private final UserRepository userRepository;
    private final AuthService authService;

    private record FixedProduct(
            String key,
            String name,
            int quantityNeeded,
            int quantityReceived,
            String unit,
            BigDecimal defaultPrice,
            String tag,
            String imagePath
    ) {}

    public static final int FIXED_PRODUCT_COUNT = 8;

    private static final List<FixedProduct> FIXED_CATALOG = List.of(
            new FixedProduct("support-1-family", "Support a Family", 45, 4, "unit", new BigDecimal("2000"), null, "/images/products/support-family.png"),
            new FixedProduct("support-5-families", "Support 5 Families", 39, 3, "unit", new BigDecimal("10000"), null, "/images/products/support-5-families.png"),
            new FixedProduct("grocery-kit", "Grocery Kit", 852, 85, "unit", new BigDecimal("800"), "Most Impactful", "/images/products/grocery-kit.png"),
            new FixedProduct("rice-12kg", "Rice 12 Kg", 920, 60, "unit", new BigDecimal("800"), null, "/images/products/rice-12kg.jpg"),
            new FixedProduct("atta-20kg", "Atta 20Kg", 946, 55, "unit", new BigDecimal("825"), null, "/images/products/atta-20kg.png"),
            new FixedProduct("desi-ghee", "Desi Ghee", 977, 40, "unit", new BigDecimal("975"), null, "/images/products/desi-ghee.jpg"),
            new FixedProduct("refined-oil-1l", "Refined oil 1L", 979, 50, "unit", new BigDecimal("180"), null, "/images/products/refined-oil.png"),
            new FixedProduct("moong-dal-7kg", "Moong dal 7Kg", 451, 30, "unit", new BigDecimal("700"), null, "/images/products/moong-dal.png")
    );

    @Data
    public static class PriceUpdateRequest {
        private BigDecimal pricePerUnit;
    }

    @Data
    public static class Response {
        private Long id;
        private Long careCenterId;
        private String careCenterName;
        private String productKey;
        private String name;
        private Integer quantityNeeded;
        private Integer quantityReceived;
        private String unit;
        private BigDecimal pricePerUnit;
        private String tag;
        private String imagePath;

        public static Response from(BasicNeed b) {
            Response r = new Response();
            r.setId(b.getId());
            if (b.getCareCenter() != null) {
                r.setCareCenterId(b.getCareCenter().getId());
                r.setCareCenterName(
                    b.getCareCenter().getOrganizationName() != null && !b.getCareCenter().getOrganizationName().isBlank()
                        ? b.getCareCenter().getOrganizationName()
                        : b.getCareCenter().getName()
                );
            }
            r.setProductKey(b.getProductKey());
            r.setName(b.getName());
            r.setQuantityNeeded(b.getQuantityNeeded());
            r.setQuantityReceived(b.getQuantityReceived() != null ? b.getQuantityReceived() : 0);
            r.setUnit(b.getUnit() != null && !b.getUnit().isBlank() ? b.getUnit() : "unit");
            r.setPricePerUnit(b.getPricePerUnit());
            r.setTag(b.getTag());
            r.setImagePath(b.getImagePath());
            return r;
        }
    }

    private List<BasicNeed> ensureFixedCatalog(User careCenter) {
        for (FixedProduct fp : FIXED_CATALOG) {
            if (basicNeedRepository.findByCareCenterAndProductKey(careCenter, fp.key()).isEmpty()) {
                BasicNeed b = new BasicNeed();
                b.setCareCenter(careCenter);
                b.setProductKey(fp.key());
                b.setName(fp.name());
                b.setQuantityNeeded(fp.quantityNeeded());
                b.setQuantityReceived(fp.quantityReceived());
                b.setUnit(fp.unit());
                b.setPricePerUnit(fp.defaultPrice());
                b.setTag(fp.tag());
                b.setImagePath(fp.imagePath());
                b.setCreatedAt(LocalDateTime.now());
                b.setUpdatedAt(LocalDateTime.now());
                basicNeedRepository.save(b);
            }
        }
        return basicNeedRepository.findByCareCenterOrderByIdAsc(careCenter)
                .stream()
                .filter(b -> b.getProductKey() != null)
                .collect(Collectors.toList());
    }

    @GetMapping("/carecenter/{careCenterId}")
    @Transactional
    public ResponseEntity<List<Response>> listByCareCenter(@PathVariable Long careCenterId) {
        User careCenter = userRepository.findById(careCenterId)
                .orElseThrow(() -> new ResourceNotFoundException("Care center not found: " + careCenterId));
        List<Response> list = ensureFixedCatalog(careCenter)
                .stream().map(Response::from).collect(Collectors.toList());
        return ResponseEntity.ok(list);
    }

    @GetMapping("/my")
    @PreAuthorize("hasRole('CONSUMER')")
    @Transactional
    public ResponseEntity<List<Response>> listMine(@AuthenticationPrincipal UserDetails userDetails) {
        User user = authService.findByEmail(userDetails.getUsername());
        List<Response> list = ensureFixedCatalog(user)
                .stream().map(Response::from).collect(Collectors.toList());
        return ResponseEntity.ok(list);
    }

    /**
     * Care Center can update ONLY the price per unit of a fixed product.
     */
    @PutMapping("/{id}/price")
    @PreAuthorize("hasRole('CONSUMER')")
    @Transactional
    public ResponseEntity<Response> updatePrice(
            @PathVariable Long id,
            @RequestBody PriceUpdateRequest req,
            @AuthenticationPrincipal UserDetails userDetails
    ) {
        if (req == null || req.getPricePerUnit() == null || req.getPricePerUnit().compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Price per unit must be greater than 0.");
        }
        User user = authService.findByEmail(userDetails.getUsername());
        BasicNeed b = basicNeedRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Basic need product not found: " + id));
        if (!b.getCareCenter().getId().equals(user.getId())) {
            throw new IllegalArgumentException("You can only edit prices for your own care center.");
        }

        b.setPricePerUnit(req.getPricePerUnit());
        b.setUpdatedAt(LocalDateTime.now());
        return ResponseEntity.ok(Response.from(basicNeedRepository.save(b)));
    }
}
