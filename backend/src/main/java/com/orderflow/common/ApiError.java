package com.orderflow.common;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/** The single error body returned by every failing endpoint. Never contains stack traces. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ApiError(Instant timestamp, int status, String code, String message, String path,
                       List<FieldIssue> fieldErrors, Map<String, Object> details) {

    public record FieldIssue(String field, String message) {}

    public static ApiError of(int status, String code, String message, String path) {
        return new ApiError(Instant.now(), status, code, message, path, null, null);
    }
}
