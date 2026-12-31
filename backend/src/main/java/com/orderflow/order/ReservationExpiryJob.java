package com.orderflow.order;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;

/**
 * Releases stock held by orders nobody paid for. Each order is expired in its own transaction (via the
 * OrderService proxy), so one bad row cannot block the rest of the batch.
 */
@Component
public class ReservationExpiryJob {
    private static final Logger log = LoggerFactory.getLogger(ReservationExpiryJob.class);
    private static final int BATCH = 100;

    private final OrderService orderService;

    public ReservationExpiryJob(OrderService orderService) { this.orderService = orderService; }

    @Scheduled(fixedDelayString = "${orderflow.reservation.sweep-interval-ms}")
    public void scheduledSweep() { sweepNow(); }

    /** @return number of orders that were expired */
    public int sweepNow() {
        List<Long> ids = orderService.findExpiredIds(Instant.now(), BATCH);
        int expired = 0;
        for (Long id : ids) {
            try {
                if (orderService.expireIfDue(id)) expired++;
            } catch (RuntimeException ex) {
                log.warn("Could not expire order {}: {}", id, ex.getMessage());
            }
        }
        if (expired > 0) log.info("Expired {} unpaid order(s) and released their stock", expired);
        return expired;
    }
}
