package com.orderflow.payment;

import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.ThreadLocalRandom;

/**
 * Stand-in for a payment gateway. It lives in the backend on purpose: the browser can only ASK for a
 * scenario; the outcome that changes order state is always decided and persisted here.
 */
@Component
public class PaymentSimulator {
    /** There is no real gateway in this project; the UI uses this flag to label payments as simulated. */
    public static final boolean SIMULATED = true;

    public record Outcome(boolean approved, String failureReason, String providerReference) {}

    private static final List<String> DECLINE_REASONS = List.of(
            "Simulated decline: insufficient funds",
            "Simulated decline: card expired",
            "Simulated decline: issuer unavailable");

    public Outcome decide(PaymentScenario scenario) {
        boolean approved = switch (scenario) {
            case APPROVE -> true;
            case DECLINE -> false;
            case RANDOM -> ThreadLocalRandom.current().nextInt(100) < 70;
        };
        String reference = "SIM-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        if (approved) return new Outcome(true, null, reference);
        String reason = DECLINE_REASONS.get(ThreadLocalRandom.current().nextInt(DECLINE_REASONS.size()));
        return new Outcome(false, reason, reference);
    }
}
