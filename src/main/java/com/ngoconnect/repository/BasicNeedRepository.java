package com.ngoconnect.repository;

import com.ngoconnect.entity.BasicNeed;
import com.ngoconnect.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface BasicNeedRepository extends JpaRepository<BasicNeed, Long> {
    List<BasicNeed> findByCareCenterOrderByIdAsc(User careCenter);
    List<BasicNeed> findByCareCenterIdOrderByIdAsc(Long careCenterId);
    Optional<BasicNeed> findByCareCenterAndProductKey(User careCenter, String productKey);
    long countByCareCenterId(Long careCenterId);
}
