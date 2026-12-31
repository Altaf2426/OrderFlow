package com.orderflow.common;

import org.springframework.data.domain.Page;

import java.util.List;
import java.util.function.Function;

/** Stable pagination envelope (0-based page index). Avoids leaking Spring's internal Page JSON shape. */
public record PageResponse<T>(List<T> content, int page, int size, long totalElements, int totalPages,
                              boolean first, boolean last) {

    public static <T> PageResponse<T> of(Page<T> p) {
        return new PageResponse<>(p.getContent(), p.getNumber(), p.getSize(), p.getTotalElements(),
                p.getTotalPages(), p.isFirst(), p.isLast());
    }

    public static <S, T> PageResponse<T> of(Page<S> p, Function<S, T> mapper) {
        return of(p.map(mapper));
    }
}
