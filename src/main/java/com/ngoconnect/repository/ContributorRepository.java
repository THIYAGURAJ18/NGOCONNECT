package com.ngoconnect.repository;

import com.ngoconnect.entity.Contributor;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface ContributorRepository extends JpaRepository<Contributor, Long> {
    Optional<Contributor> findByUserId(Long userId);
    boolean existsByUserId(Long userId);
}
