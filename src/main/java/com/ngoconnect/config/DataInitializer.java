package com.ngoconnect.config;

import com.ngoconnect.entity.User;
import com.ngoconnect.repository.*;
import com.ngoconnect.service.UserRoleSyncService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * Initializes system state on startup without seeding demo accounts.
 * Users register through the signup flow and are synced into contributors, ngos, and consumers tables.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class DataInitializer implements CommandLineRunner {

    private final UserRepository userRepository;
    private final UserRoleSyncService userRoleSyncService;

    @Override
    public void run(String... args) {
        // Ensure all registered users are verified and synced into role tables
        userRepository.findAll().forEach(u -> {
            if (!u.isVerified()) {
                u.setVerified(true);
                userRepository.save(u);
            }
            userRoleSyncService.syncUser(u);
        });
        log.info("Synchronized registered users into contributors, ngos, and consumers tables.");
    }
}
