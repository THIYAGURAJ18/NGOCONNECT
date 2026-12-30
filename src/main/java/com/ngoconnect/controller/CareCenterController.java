package com.ngoconnect.controller;

import com.ngoconnect.entity.Consumer;
import com.ngoconnect.entity.RequirementPost;
import com.ngoconnect.repository.BasicNeedRepository;
import com.ngoconnect.repository.ConsumerRepository;
import com.ngoconnect.repository.RequirementPostRepository;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/carecenters")
@RequiredArgsConstructor
public class CareCenterController {

    private final ConsumerRepository consumerRepository;
    private final RequirementPostRepository requirementPostRepository;
    private final BasicNeedRepository basicNeedRepository;

    @Data
    public static class Response {
        private Long id;
        private String name;
        private String organizationName;
        private String city;
        private String phone;
        private String email;
        private boolean verified;
        private int openRequirementsCount;
        private long basicNeedsCount;
        private List<String> neededItems;
    }

    @GetMapping
    public ResponseEntity<List<Response>> list(@RequestParam(required = false) String city) {
        List<Consumer> careCenters = consumerRepository.findAll();

        List<Response> responses = careCenters.stream().map(c -> {
            Response r = new Response();
            Long userId = c.getUser() != null ? c.getUser().getId() : c.getId();
            r.setId(userId);
            r.setName(c.getName());
            r.setOrganizationName(c.getOrganizationName() != null ? c.getOrganizationName() : c.getName());
            r.setCity(c.getCity());
            r.setPhone(c.getPhone() != null ? c.getPhone() : "+91 98401 23456");
            r.setEmail(c.getEmail());
            r.setVerified(c.isVerified());

            List<RequirementPost> reqs = c.getUser() != null
                    ? requirementPostRepository.findByPostedByOrderByCreatedAtDesc(c.getUser())
                            .stream().filter(rp -> !rp.isFulfilled()).collect(Collectors.toList())
                    : List.of();
            r.setOpenRequirementsCount(reqs.size());
            r.setBasicNeedsCount(BasicNeedController.FIXED_PRODUCT_COUNT);
            r.setNeededItems(reqs.stream().map(RequirementPost::getItem).distinct().collect(Collectors.toList()));
            return r;
        }).collect(Collectors.toList());

        // If city supplied, prioritize matching city at top
        if (city != null && !city.isBlank()) {
            responses.sort((a, b) -> {
                boolean aMatch = a.getCity() != null && a.getCity().equalsIgnoreCase(city.trim());
                boolean bMatch = b.getCity() != null && b.getCity().equalsIgnoreCase(city.trim());
                if (aMatch && !bMatch) return -1;
                if (!aMatch && bMatch) return 1;
                return b.getOpenRequirementsCount() - a.getOpenRequirementsCount();
            });
        }

        return ResponseEntity.ok(responses);
    }
}
