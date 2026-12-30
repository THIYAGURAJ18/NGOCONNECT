package com.ngoconnect.config;

import com.ngoconnect.entity.User;
import com.ngoconnect.repository.UserRepository;
import com.ngoconnect.service.UserRoleSyncService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * Initializes system state on startup without seeding demo accounts.
 * Creates an ADMIN account only when ADMIN_EMAIL and ADMIN_PASSWORD environment variables are provided.
 * Users register through the signup flow and are synced into contributors, ngos, and consumers tables.
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class DataInitializer implements CommandLineRunner {

    private final UserRepository userRepository;
    private final UserRoleSyncService userRoleSyncService;
    private final PasswordEncoder passwordEncoder;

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

        seedAdminFromEnv();
    }

    private void seedAdminFromEnv() {
        String adminEmail = System.getenv("ADMIN_EMAIL");
        String adminPassword = System.getenv("ADMIN_PASSWORD");

        if (adminEmail == null || adminEmail.isBlank() || adminPassword == null || adminPassword.isBlank()) {
            return;
        }

        String normalizedEmail = adminEmail.trim().toLowerCase();
        if (userRepository.existsByEmail(normalizedEmail)) {
            return;
        }

        User admin = new User();
        admin.setName("Administrator");
        admin.setEmail(normalizedEmail);
        admin.setPassword(passwordEncoder.encode(adminPassword));
        admin.setRole(User.Role.ADMIN);
        admin.setVerified(true);
        userRepository.save(admin);

        log.info("Initialized ADMIN account for {}", normalizedEmail);
    }
}
