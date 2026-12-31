package com.orderflow.payment;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface PaymentRepository extends JpaRepository<Payment, Long> {
    List<Payment> findByOrderIdOrderByAttemptNoAsc(Long orderId);
    long countByOrderId(Long orderId);
    Optional<Payment> findTopByOrderIdAndStatusOrderByAttemptNoDesc(Long orderId, PaymentStatus status);
}
