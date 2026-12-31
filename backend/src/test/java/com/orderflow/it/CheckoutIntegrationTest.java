package com.orderflow.it;

import com.orderflow.support.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultHandlers.print;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class CheckoutIntegrationTest extends AbstractIntegrationTest {

    @Test
    void checkoutReservesStockSnapshotsItemsAndEmptiesCart() throws Exception {
        long pid = createProduct("CO-1", "20.00", 10);
        String token = register("buyer@example.com");
        addToCart(token, pid, 3);

        checkout(token, "checkout-key-1")
                .andExpect(status().isCreated())
                .andExpect(header().string("Idempotent-Replay", "false"))
                .andExpect(jsonPath("$.status").value("PENDING_PAYMENT"))
                .andExpect(jsonPath("$.totalAmount").value(60.00))
                .andExpect(jsonPath("$.items[0].unitPrice").value(20.00))
                .andExpect(jsonPath("$.canPay").value(true))
                .andExpect(jsonPath("$.history", hasSize(1)));

        assertThat(intQuery("select reserved from inventory where product_id = ?", pid)).isEqualTo(3);
        assertThat(intQuery("select on_hand from inventory where product_id = ?", pid)).isEqualTo(10);   // not deducted until paid
        getAs(token, "/api/cart").andExpect(jsonPath("$.items", hasSize(0)));
        jdbc.update("update products set price = 99.00 where id = ?", pid);                              // snapshot must not change
        getAs(token, "/api/orders/1").andExpect(jsonPath("$.items[0].unitPrice").value(20.00));
    }

    @Test
    void retryWithSameKeyReturnsOriginalOrderAndDoesNotReserveTwice() throws Exception {
        long pid = createProduct("CO-2", "10.00", 10);
        String token = register("retry@example.com");
        addToCart(token, pid, 2);
        long first = read(checkout(token, "same-key-123")).get("id").asLong();

        checkout(token, "same-key-123").andExpect(status().isOk())
                .andExpect(header().string("Idempotent-Replay", "true"))
                .andExpect(jsonPath("$.id").value(first));
        assertThat(intQuery("select count(*) from orders")).isEqualTo(1);
        assertThat(intQuery("select reserved from inventory where product_id = ?", pid)).isEqualTo(2);
    }

    @Test
    void sameKeyWithDifferentDetailsIsRejected() throws Exception {
        long pid = createProduct("CO-3", "10.00", 10);
        String token = register("reuse@example.com");
        addToCart(token, pid, 1);
        checkout(token, "reused-key-1").andExpect(status().isCreated());
        call(post("/api/checkout").header("Idempotency-Key", "reused-key-1"), token,
                Map.of("shippingName", "Someone Else", "shippingAddress", "Elsewhere 9"))
                .andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("IDEMPOTENCY_KEY_REUSED"));
    }

    @Test
    void insufficientStockRollsBackEverythingAndKeyCanBeRetried() throws Exception {
        long plenty = createProduct("CO-4A", "5.00", 10);
        long scarce = createProduct("CO-4B", "5.00", 5);
        String token = register("short@example.com");
        addToCart(token, plenty, 2);
        addToCart(token, scarce, 4);
        jdbc.update("update inventory set on_hand = 1 where product_id = ?", scarce);     // someone else bought it meanwhile

        checkout(token, "failing-key-1").andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INSUFFICIENT_STOCK"))
                .andExpect(jsonPath("$.details.items[0].available").value(1))
                .andExpect(jsonPath("$.details.items[0].requested").value(4));
        assertThat(intQuery("select count(*) from orders")).isZero();
        assertThat(intQuery("select reserved from inventory where product_id = ?", plenty)).isZero();   // reservation of line 1 rolled back
        assertThat(intQuery("select count(*) from idempotency_keys")).isZero();
        getAs(token, "/api/cart").andExpect(jsonPath("$.items", hasSize(2)));                           // cart untouched

        jdbc.update("update inventory set on_hand = 5 where product_id = ?", scarce);
        checkout(token, "failing-key-1").andExpect(status().isCreated());                                // same key works after the fix
    }

    @Test
    void emptyCartMissingHeaderAndInactiveProductAreHandled() throws Exception {
        String token = register("edge@example.com");
        checkout(token, "empty-cart-1").andExpect(status().isUnprocessableEntity()).andExpect(jsonPath("$.code").value("CART_EMPTY"));
        call(post("/api/checkout"), token, Map.of("shippingName", "A", "shippingAddress", "B"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("MISSING_HEADER"));
        checkout(token, "x").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_IDEMPOTENCY_KEY"));

        long pid = createProduct("CO-5", "5.00", 5);
        addToCart(token, pid, 1);
        jdbc.update("update products set active = false where id = ?", pid);
        checkout(token, "inactive-key-1").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("PRODUCT_UNAVAILABLE"));
    }
}
