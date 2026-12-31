package com.orderflow.payment;

/** Demo control for the SIMULATED gateway: lets a tester force an outcome. No card data is ever involved. */
public enum PaymentScenario {
    APPROVE("Approve", "The simulated gateway accepts the payment."),
    DECLINE("Decline", "The simulated gateway rejects it, so you can try the retry flow."),
    RANDOM("Random", "About 7 in 10 attempts succeed.");

    private final String label;
    private final String description;

    PaymentScenario(String label, String description) { this.label = label; this.description = description; }

    public String label() { return label; }
    public String description() { return description; }
}
