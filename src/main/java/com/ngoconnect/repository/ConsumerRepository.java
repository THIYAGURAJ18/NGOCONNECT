package com.ngoconnect.repository;

import com.ngoconnect.entity.Consumer;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface ConsumerRepository extends JpaRepository<Consumer, Long> {
    Optional<Consumer> findByUserId(Long userId);
    boolean existsByUserId(Long userId);
}
