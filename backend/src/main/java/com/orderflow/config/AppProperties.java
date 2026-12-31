package com.orderflow.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

/** Typed binding for every "orderflow.*" property in application.yml. Nothing below is hard-coded in Java. */
@ConfigurationProperties(prefix = "orderflow")
public record AppProperties(Jwt jwt, Cors cors, Reservation reservation, Seed seed, Stock stock, Shop shop) {
    public record Jwt(String secret, long expirationMinutes) {}
    /** Origin patterns, e.g. "http://localhost:*" (any port) or "https://shop.example.com". */
    public record Cors(List<String> allowedOrigins) {}
    public record Reservation(long ttlMinutes, long sweepIntervalMs) {}
    public record Seed(boolean enabled, String adminEmail, String adminPassword, String adminName,
                       String customerEmail, String customerPassword, String customerName) {}
    public record Stock(int lowStockThreshold) {}
    public record Shop(String currency, String locale, int defaultPageSize, int ordersPageSize, int adminPageSize) {}
}
