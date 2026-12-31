package com.orderflow.config;

import java.util.List;

/** Everything the UI needs to know that is not user data. Served by GET /api/config so the frontend hard-codes none of it. */
public record AppConfigResponse(String currency, String locale, boolean paymentSimulated,
                                int defaultPageSize, int ordersPageSize, int adminPageSize,
                                int maxLineQuantity, int lowStockThreshold, long reservationTtlMinutes,
                                List<String> orderStatuses, List<Option> paymentScenarios,
                                List<Option> catalogueSorts, List<Option> adminProductSorts) {

    public record Option(String value, String label, String description) {}
}
