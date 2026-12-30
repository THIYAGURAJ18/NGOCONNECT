package com.ngoconnect.controller;

import com.ngoconnect.service.RecommendationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/recommendations")
@RequiredArgsConstructor
public class RecommendationController {

    private final RecommendationService recommendationService;

    @GetMapping
    public ResponseEntity<RecommendationService.RecommendationResponse> getRecommendations(
        @RequestParam(required = false) String city,
        @RequestParam(defaultValue = "6") int limit
    ) {
        return ResponseEntity.ok(recommendationService.analyzeNeeds(city, limit));
    }
}
