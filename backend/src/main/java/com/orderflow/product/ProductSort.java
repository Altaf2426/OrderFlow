package com.orderflow.product;

import java.util.Arrays;

/** The ONLY definition of sort options: used to validate requests and published to the UI via /api/config. */
public enum ProductSort {
    NAME_ASC("name_asc", "Name A–Z", false),
    NAME_DESC("name_desc", "Name Z–A", false),
    PRICE_ASC("price_asc", "Price, low to high", false),
    PRICE_DESC("price_desc", "Price, high to low", false),
    NEWEST("newest", "Newest first", false),
    STOCK_ASC("stock_asc", "Lowest stock first", true);

    private final String value;
    private final String label;
    private final boolean adminOnly;

    ProductSort(String value, String label, boolean adminOnly) { this.value = value; this.label = label; this.adminOnly = adminOnly; }

    public String value() { return value; }
    public String label() { return label; }
    public boolean adminOnly() { return adminOnly; }

    /** Falls back to the default for unknown values; admin-only sorts are ignored on the public catalogue. */
    public static ProductSort parse(String raw, boolean admin) {
        return Arrays.stream(values())
                .filter(s -> s.value.equals(raw) && (admin || !s.adminOnly))
                .findFirst().orElse(NAME_ASC);
    }
}
