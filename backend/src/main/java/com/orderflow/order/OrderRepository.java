package com.orderflow.order;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface OrderRepository extends JpaRepository<CustomerOrder, Long>, JpaSpecificationExecutor<CustomerOrder> {

    /** SELECT ... FOR UPDATE: concurrent state transitions on one order are serialised by PostgreSQL. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from CustomerOrder o where o.id = :id")
    Optional<CustomerOrder> findByIdForUpdate(@Param("id") Long id);

    Optional<CustomerOrder> findByIdAndUserId(Long id, Long userId);

    Page<CustomerOrder> findByUserId(Long userId, Pageable pageable);

    Page<CustomerOrder> findByUserIdAndStatus(Long userId, OrderStatus status, Pageable pageable);

    @Query("select o.id from CustomerOrder o where o.status in :statuses and o.reservationExpiresAt < :now "
            + "order by o.reservationExpiresAt asc")
    List<Long> findExpiredIds(@Param("statuses") Collection<OrderStatus> statuses, @Param("now") Instant now, Pageable pageable);

    @Query("select o.status, count(o) from CustomerOrder o group by o.status")
    List<Object[]> countGroupedByStatus();

    @Query("select sum(o.totalAmount) from CustomerOrder o where o.status in :statuses")
    BigDecimal sumTotalByStatuses(@Param("statuses") Collection<OrderStatus> statuses);
}
