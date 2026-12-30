package com.ngoconnect.service;

import com.ngoconnect.dto.RequirementPostDto;
import com.ngoconnect.entity.DonationPost;
import com.ngoconnect.entity.RequirementPost;
import com.ngoconnect.repository.DonationPostRepository;
import com.ngoconnect.repository.RequirementPostRepository;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class RecommendationService {

    private final RequirementPostRepository requirementPostRepository;
    private final DonationPostRepository donationPostRepository;

    @Data
    public static class RecommendedNeed {
        private RequirementPostDto.Response requirement;
        private int priorityScore; // 0-100
        private String priorityLevel; // IMMEDIATE, HIGH, MODERATE, LOW
        private int supplyAvailable;
        private int supplyGap;
        private int centersRequestingSameItem;
        private long waitingDays;
        private List<String> reasons = new ArrayList<>();
    }

    @Data
    public static class ItemDemandSummary {
        private String item;
        private int totalQuantityNeeded;
        private int careCenterCount;
        private int highUrgencyCount;
        private int supplyAvailable;
        private int supplyGap;
        private String topCity;
    }

    @Data
    public static class AnalysisSummary {
        private int totalOpenNeeds;
        private int immediateCount;
        private int highCount;
        private int shortageItemsCount;
        private String topCategory;
        private LocalDateTime analyzedAt;
    }

    @Data
    public static class RecommendationResponse {
        private AnalysisSummary summary;
        private List<RecommendedNeed> recommendations;
        private List<ItemDemandSummary> topItems;
    }

    /**
     * Analyzes all unfulfilled care center requirements alongside available POSTED donations
     * to recommend the most needed and immediate items across all care centers.
     */
    public RecommendationResponse analyzeNeeds(String preferredCity, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 50));
        String cityFilter = (preferredCity != null && !preferredCity.isBlank()) ? preferredCity.trim().toLowerCase() : null;

        List<RequirementPost> openRequirements = requirementPostRepository.findAll().stream()
                .filter(r -> !r.isFulfilled())
                .collect(Collectors.toList());

        List<DonationPost> availableDonations = donationPostRepository
                .findByStatusOrderByCreatedAtDesc(DonationPost.Status.POSTED);

        // Aggregate available donation quantity by normalized category (global & per-city)
        Map<String, Integer> globalSupplyByItem = new HashMap<>();
        for (DonationPost d : availableDonations) {
            if (d.getCategory() == null) continue;
            String key = normalize(d.getCategory());
            int qty = d.getQuantity() != null ? d.getQuantity() : 0;
            globalSupplyByItem.merge(key, qty, Integer::sum);
        }

        // Group open requirements by normalized item name to find cross-center demand
        Map<String, List<RequirementPost>> reqsByItem = openRequirements.stream()
                .collect(Collectors.groupingBy(r -> normalize(r.getItem())));

        List<RecommendedNeed> scored = new ArrayList<>();
        LocalDateTime now = LocalDateTime.now();

        for (RequirementPost req : openRequirements) {
            String itemKey = normalize(req.getItem());
            List<RequirementPost> sameItemReqs = reqsByItem.getOrDefault(itemKey, List.of());

            long distinctCenters = sameItemReqs.stream()
                    .map(r -> r.getPostedBy() != null ? r.getPostedBy().getId() : null)
                    .filter(Objects::nonNull)
                    .distinct()
                    .count();
            int centerCount = (int) Math.max(1, distinctCenters);

            int neededQty = req.getQuantityNeeded() != null ? req.getQuantityNeeded() : 0;
            int supplyAvailable = globalSupplyByItem.getOrDefault(itemKey, 0);
            int supplyGap = Math.max(0, neededQty - supplyAvailable);

            long waitingDays = req.getCreatedAt() != null
                    ? Math.max(0, Duration.between(req.getCreatedAt(), now).toDays())
                    : 0;

            List<String> reasons = new ArrayList<>();
            int score = 0;

            // 1. Urgency weight (max 45 pts)
            RequirementPost.Urgency urgency = req.getUrgency() != null ? req.getUrgency() : RequirementPost.Urgency.MEDIUM;
            if (urgency == RequirementPost.Urgency.HIGH) {
                score += 45;
                reasons.add("Marked HIGH urgency");
            } else if (urgency == RequirementPost.Urgency.MEDIUM) {
                score += 25;
                reasons.add("Medium urgency need");
            } else {
                score += 10;
            }

            // 2. Supply gap / shortage weight (max 25 pts)
            if (supplyAvailable == 0) {
                score += 25;
                reasons.add("Critical shortage (0 matching donations available)");
            } else if (supplyGap > 0) {
                double shortageRatio = neededQty > 0 ? Math.min(1.0, (double) supplyGap / neededQty) : 0.5;
                int gapPts = (int) Math.round(10 + shortageRatio * 10);
                score += gapPts;
                reasons.add("Partial supply gap: " + supplyGap + " more needed");
            }

            // 3. Demand quantity scale (max 15 pts)
            if (neededQty > 0) {
                int qtyPts = Math.min(15, (int) Math.round(Math.log10(neededQty + 1) * 7.5));
                score += qtyPts;
            }

            // 4. Cross-center demand frequency (max 10 pts)
            if (centerCount > 1) {
                int demandPts = Math.min(10, (centerCount - 1) * 5);
                score += demandPts;
                reasons.add("Requested by " + centerCount + " care centers");
            }

            // 5. Waiting time boost (max 5 pts)
            if (waitingDays >= 1) {
                int waitPts = (int) Math.min(5, waitingDays);
                score += waitPts;
                reasons.add("Waiting " + waitingDays + " day" + (waitingDays == 1 ? "" : "s"));
            }

            // Optional local city tie-breaker boost (+5)
            boolean cityMatch = cityFilter != null && req.getCity() != null
                    && req.getCity().trim().toLowerCase().equals(cityFilter);
            if (cityMatch) {
                score += 5;
                reasons.add("Matches your city (" + req.getCity() + ")");
            }

            score = Math.min(100, score);

            String level;
            if (score >= 75) {
                level = "IMMEDIATE";
            } else if (score >= 50) {
                level = "HIGH";
            } else if (score >= 30) {
                level = "MODERATE";
            } else {
                level = "LOW";
            }

            RecommendedNeed rn = new RecommendedNeed();
            rn.setRequirement(RequirementPostDto.Response.from(req));
            rn.setPriorityScore(score);
            rn.setPriorityLevel(level);
            rn.setSupplyAvailable(supplyAvailable);
            rn.setSupplyGap(supplyGap);
            rn.setCentersRequestingSameItem(centerCount);
            rn.setWaitingDays(waitingDays);
            rn.setReasons(reasons);
            scored.add(rn);
        }

        // Sort highest score first, then higher urgency, then larger gap, then older first
        scored.sort((a, b) -> {
            int scoreDiff = Integer.compare(b.getPriorityScore(), a.getPriorityScore());
            if (scoreDiff != 0) return scoreDiff;
            int gapDiff = Integer.compare(b.getSupplyGap(), a.getSupplyGap());
            if (gapDiff != 0) return gapDiff;
            return Long.compare(b.getWaitingDays(), a.getWaitingDays());
        });

        // Build aggregated demand per item across all care centers
        List<ItemDemandSummary> topItems = new ArrayList<>();
        for (Map.Entry<String, List<RequirementPost>> entry : reqsByItem.entrySet()) {
            List<RequirementPost> group = entry.getValue();
            String displayName = group.get(0).getItem();
            int totalQty = group.stream().mapToInt(r -> r.getQuantityNeeded() != null ? r.getQuantityNeeded() : 0).sum();
            int highCount = (int) group.stream().filter(r -> r.getUrgency() == RequirementPost.Urgency.HIGH).count();
            int distinctCenters = (int) Math.max(1, group.stream()
                    .map(r -> r.getPostedBy() != null ? r.getPostedBy().getId() : null)
                    .filter(Objects::nonNull)
                    .distinct()
                    .count());
            int supply = globalSupplyByItem.getOrDefault(entry.getKey(), 0);
            int gap = Math.max(0, totalQty - supply);

            String topCity = group.stream()
                    .map(RequirementPost::getCity)
                    .filter(Objects::nonNull)
                    .collect(Collectors.groupingBy(c -> c, Collectors.counting()))
                    .entrySet().stream()
                    .max(Map.Entry.comparingByValue())
                    .map(Map.Entry::getKey)
                    .orElse("");

            ItemDemandSummary itemSummary = new ItemDemandSummary();
            itemSummary.setItem(displayName);
            itemSummary.setTotalQuantityNeeded(totalQty);
            itemSummary.setCareCenterCount(distinctCenters);
            itemSummary.setHighUrgencyCount(highCount);
            itemSummary.setSupplyAvailable(supply);
            itemSummary.setSupplyGap(gap);
            itemSummary.setTopCity(topCity);
            topItems.add(itemSummary);
        }

        topItems.sort((a, b) -> {
            int highDiff = Integer.compare(b.getHighUrgencyCount(), a.getHighUrgencyCount());
            if (highDiff != 0) return highDiff;
            int gapDiff = Integer.compare(b.getSupplyGap(), a.getSupplyGap());
            if (gapDiff != 0) return gapDiff;
            return Integer.compare(b.getCareCenterCount(), a.getCareCenterCount());
        });

        AnalysisSummary summary = new AnalysisSummary();
        summary.setTotalOpenNeeds(openRequirements.size());
        summary.setImmediateCount((int) scored.stream().filter(r -> "IMMEDIATE".equals(r.getPriorityLevel())).count());
        summary.setHighCount((int) scored.stream().filter(r -> "HIGH".equals(r.getPriorityLevel())).count());
        summary.setShortageItemsCount((int) topItems.stream().filter(i -> i.getSupplyGap() > 0).count());
        summary.setTopCategory(topItems.isEmpty() ? "—" : topItems.get(0).getItem());
        summary.setAnalyzedAt(now);

        RecommendationResponse response = new RecommendationResponse();
        response.setSummary(summary);
        response.setRecommendations(scored.stream().limit(safeLimit).collect(Collectors.toList()));
        response.setTopItems(topItems.stream().limit(5).collect(Collectors.toList()));
        return response;
    }

    private String normalize(String value) {
        return value == null ? "other" : value.trim().toLowerCase();
    }
}
