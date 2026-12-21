package com.ngoconnect.service;

import com.ngoconnect.entity.Consumer;
import com.ngoconnect.entity.Contributor;
import com.ngoconnect.entity.Ngo;
import com.ngoconnect.entity.User;
import com.ngoconnect.repository.ConsumerRepository;
import com.ngoconnect.repository.ContributorRepository;
import com.ngoconnect.repository.NgoRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Keeps the role-specific tables (contributors, ngos, consumers) synchronized with users.
 */
@Service
@RequiredArgsConstructor
public class UserRoleSyncService {

    private final ContributorRepository contributorRepository;
    private final NgoRepository ngoRepository;
    private final ConsumerRepository consumerRepository;

    @Transactional
    public void syncUser(User user) {
        if (user == null || user.getId() == null || user.getRole() == null) {
            return;
        }
        switch (user.getRole()) {
            case CONTRIBUTOR -> syncContributor(user);
            case NGO -> syncNgo(user);
            case CONSUMER -> syncConsumer(user);
            case ADMIN -> {
                // Admin accounts live only in users
            }
        }
    }

    private void syncContributor(User user) {
        Contributor c = contributorRepository.findByUserId(user.getId())
            .orElseGet(Contributor::new);
        c.setUser(user);
        c.setName(user.getName());
        c.setEmail(user.getEmail());
        c.setCity(user.getCity());
        c.setPhone(user.getPhone());
        c.setAadhaarNumber(user.getAadhaarNumber());
        c.setAadhaarVerified(user.isAadhaarVerified());
        if (user.getCreatedAt() != null) {
            c.setCreatedAt(user.getCreatedAt());
        }
        contributorRepository.save(c);
    }

    private void syncNgo(User user) {
        Ngo ngo = ngoRepository.findByUserId(user.getId())
            .orElseGet(Ngo::new);
        ngo.setUser(user);
        ngo.setName(user.getName());
        ngo.setEmail(user.getEmail());
        ngo.setOrganizationName(user.getOrganizationName());
        ngo.setCity(user.getCity());
        ngo.setPhone(user.getPhone());
        ngo.setVerified(user.isVerified());
        if (user.getCreatedAt() != null) {
            ngo.setCreatedAt(user.getCreatedAt());
        }
        ngoRepository.save(ngo);
    }

    private void syncConsumer(User user) {
        Consumer consumer = consumerRepository.findByUserId(user.getId())
            .orElseGet(Consumer::new);
        consumer.setUser(user);
        consumer.setName(user.getName());
        consumer.setEmail(user.getEmail());
        consumer.setOrganizationName(user.getOrganizationName());
        consumer.setCity(user.getCity());
        consumer.setPhone(user.getPhone());
        consumer.setVerified(user.isVerified());
        if (user.getCreatedAt() != null) {
            consumer.setCreatedAt(user.getCreatedAt());
        }
        consumerRepository.save(consumer);
    }
}
