package com.orderflow.it;

import com.orderflow.support.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CatalogueAndCartIntegrationTest extends AbstractIntegrationTest {

    @Test
    void cataloguePaginatesFiltersSortsAndHidesInactiveProducts() throws Exception {
        for (int i = 1; i <= 7; i++) createProduct("P-" + i, i + ".00", i == 7 ? 0 : 10);
        long hidden = createProduct("HIDDEN", "1.00", 5);
        jdbc.update("update products set active = false where id = ?", hidden);

        getAs(null, "/api/products?size=3&page=0&sort=price_desc")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(3)))
                .andExpect(jsonPath("$.totalElements").value(7))
                .andExpect(jsonPath("$.totalPages").value(3))
                .andExpect(jsonPath("$.content[0].sku").value("P-7"))
                .andExpect(jsonPath("$.content[0].availability").value("OUT_OF_STOCK"));
        getAs(null, "/api/products?inStock=true").andExpect(jsonPath("$.totalElements").value(6));
        getAs(null, "/api/products?q=p-3").andExpect(jsonPath("$.totalElements").value(1));
        getAs(null, "/api/products?category=Nope").andExpect(jsonPath("$.content", hasSize(0)));
        getAs(null, "/api/products/" + hidden)                         // direct link still works but is flagged
                .andExpect(status().isOk()).andExpect(jsonPath("$.availability").value("UNAVAILABLE"));
        getAs(null, "/api/products/99999").andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void cartAddUpdateRemoveAndStockValidation() throws Exception {
        long pid = createProduct("CART-1", "12.50", 5);
        String token = register("cart@example.com");

        addToCart(token, pid, 2).andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].lineTotal").value(25.00))
                .andExpect(jsonPath("$.estimatedTotal").value(25.00));
        addToCart(token, pid, 1).andExpect(jsonPath("$.items[0].quantity").value(3));      // increments, no duplicate line

        addToCart(token, pid, 5).andExpect(status().isConflict())                           // 3 + 5 > 5 available
                .andExpect(jsonPath("$.code").value("INSUFFICIENT_STOCK"))
                .andExpect(jsonPath("$.details.available").value(5));

        call(put("/api/cart/items/" + pid), token, Map.of("quantity", 4)).andExpect(jsonPath("$.items[0].quantity").value(4));
        call(put("/api/cart/items/" + pid), token, Map.of("quantity", 0)).andExpect(status().isBadRequest());
        call(delete("/api/cart/items/" + pid), token, null).andExpect(jsonPath("$.items", hasSize(0)));
    }

    @Test
    void cartFlagsLinesThatBecameUnavailable() throws Exception {
        long pid = createProduct("CART-2", "5.00", 5);
        String token = register("cart2@example.com");
        addToCart(token, pid, 3);
        jdbc.update("update inventory set on_hand = 1 where product_id = ?", pid);
        getAs(token, "/api/cart").andExpect(jsonPath("$.hasIssues").value(true))
                .andExpect(jsonPath("$.items[0].issue").value("INSUFFICIENT_STOCK"));
        jdbc.update("update products set active = false where id = ?", pid);
        getAs(token, "/api/cart").andExpect(jsonPath("$.items[0].issue").value("PRODUCT_UNAVAILABLE"));
        addToCart(token, pid, 1).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PRODUCT_UNAVAILABLE"));
    }
}
