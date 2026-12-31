package com.orderflow.common;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;

/** Small text helpers shared by services. */
public final class Texts {
    private Texts() {}

    public static String blankToEmpty(String s) {
        return s == null ? "" : s.trim();
    }

    /** Lower-cases and escapes LIKE wildcards so user input is matched literally (PostgreSQL's default escape is backslash). */
    public static String likeTerm(String s) {
        return blankToEmpty(s).toLowerCase()
                .replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    public static String sha256Hex(String input) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public static int clampPage(int page) { return Math.max(0, page); }

    public static int clampSize(int size) { return Math.min(Math.max(1, size), 100); }
}
