package com.orderflow.it;

import com.orderflow.order.ReservationExpiryJob;
import com.orderflow.support.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class OrderLifecycleIntegrationTest extends AbstractIntegrationTest {
    @Autowired ReservationExpiryJob expiryJob;

    @Test
    void approvedPaymentMarksPaidAndConvertsReservationIntoDeduction() throws Exception {
        long pid = createProduct("LC-1", "10.00", 10);
        String token = register("pay@example.com");
        long id = placeOrder(token, pid, 4);

        pay(token, id, "APPROVE").andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PAID"))
                .andExpect(jsonPath("$.payment.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.payment.simulated").value(true))
                .andExpect(jsonPath("$.canPay").value(false))
                .andExpect(jsonPath("$.history", hasSize(2)));
        assertThat(intQuery("select on_hand from inventory where product_id = ?", pid)).isEqualTo(6);
        assertThat(intQuery("select reserved from inventory where product_id = ?", pid)).isZero();
        pay(token, id, "APPROVE").andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVALID_ORDER_STATE"));
    }

    @Test
    void declinedPaymentKeepsReservationAndAllowsRetry() throws Exception {
        long pid = createProduct("LC-2", "10.00", 10);
        String token = register("decline@example.com");
        long id = placeOrder(token, pid, 2);

        pay(token, id, "DECLINE").andExpect(status().isOk())            // a decline is a business outcome, not an HTTP error
                .andExpect(jsonPath("$.status").value("PAYMENT_FAILED"))
                .andExpect(jsonPath("$.payment.status").value("FAILED"))
                .andExpect(jsonPath("$.payment.failureReason").isNotEmpty())
                .andExpect(jsonPath("$.canPay").value(true));
        assertThat(intQuery("select reserved from inventory where product_id = ?", pid)).isEqualTo(2);

        pay(token, id, "DECLINE").andExpect(jsonPath("$.payment.attempts").value(2));
        pay(token, id, "APPROVE").andExpect(jsonPath("$.status").value("PAID")).andExpect(jsonPath("$.payment.attempts").value(3));
    }

    @Test
    void cancellingReleasesReservationOrRestocksPaidOrder() throws Exception {
        long pid = createProduct("LC-3", "10.00", 10);
        String token = register("cancel@example.com");

        long unpaid = placeOrder(token, pid, 3);
        call(post("/api/orders/" + unpaid + "/cancel"), token, null).andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED")).andExpect(jsonPath("$.canCancel").value(false));
        assertThat(intQuery("select reserved from inventory where product_id = ?", pid)).isZero();

        long paid = placeOrder(token, pid, 3);
        pay(token, paid, "APPROVE");
        assertThat(intQuery("select on_hand from inventory where product_id = ?", pid)).isEqualTo(7);
        call(post("/api/orders/" + paid + "/cancel"), token, null).andExpect(jsonPath("$.payment.status").value("REFUNDED"));
        assertThat(intQuery("select on_hand from inventory where product_id = ?", pid)).isEqualTo(10);

        call(post("/api/orders/" + paid + "/cancel"), token, null).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("INVALID_ORDER_STATE"));
    }

    @Test
    void customersCannotSeeOrActOnEachOthersOrders() throws Exception {
        long pid = createProduct("LC-4", "10.00", 10);
        String owner = register("owner@example.com");
        String intruder = register("intruder@example.com");
        long id = placeOrder(owner, pid, 1);

        getAs(intruder, "/api/orders/" + id).andExpect(status().isNotFound());
        pay(intruder, id, "APPROVE").andExpect(status().isNotFound());
        call(post("/api/orders/" + id + "/cancel"), intruder, null).andExpect(status().isNotFound());
        getAs(intruder, "/api/orders").andExpect(jsonPath("$.totalElements").value(0));
        getAs(owner, "/api/orders").andExpect(jsonPath("$.totalElements").value(1));
    }

    @Test
    void adminShipsDeliversAndInvalidOrStaleTransitionsAreRejected() throws Exception {
        long pid = createProduct("LC-5", "10.00", 10);
        String customer = register("ship@example.com");
        String admin = adminToken();
        long id = placeOrder(customer, pid, 1);

        call(patch("/api/admin/orders/" + id + "/status"), admin, Map.of("status", "SHIPPED"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("INVALID_ORDER_STATE"));   // unpaid
        pay(customer, id, "APPROVE");
        call(patch("/api/admin/orders/" + id + "/status"), admin, Map.of("status", "SHIPPED", "expectedCurrentStatus", "PENDING_PAYMENT"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("STALE_ORDER_STATE"));
        call(patch("/api/admin/orders/" + id + "/status"), admin, Map.of("status", "SHIPPED", "expectedCurrentStatus", "PAID"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("SHIPPED"));
        call(post("/api/orders/" + id + "/cancel"), customer, null).andExpect(status().isConflict());             // shipped: not cancellable
        call(patch("/api/admin/orders/" + id + "/status"), admin, Map.of("status", "DELIVERED"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.history", hasSize(4)));
        getAs(admin, "/api/admin/orders?status=DELIVERED&q=ship@example").andExpect(jsonPath("$.totalElements").value(1));
        getAs(admin, "/api/admin/stats").andExpect(jsonPath("$.ordersByStatus.DELIVERED").value(1))
                .andExpect(jsonPath("$.revenue").value(10.00));
    }

    @Test
    void expiredReservationsAreReleasedBySweeper() throws Exception {
        long pid = createProduct("LC-6", "10.00", 10);
        String token = register("slow@example.com");
        long expired = placeOrder(token, pid, 2);
        long fresh = placeOrder(token, pid, 1);
        jdbc.update("update orders set reservation_expires_at = now() - interval '1 minute' where id = ?", expired);

        assertThat(expiryJob.sweepNow()).isEqualTo(1);
        getAs(token, "/api/orders/" + expired).andExpect(jsonPath("$.status").value("CANCELLED"))
                .andExpect(jsonPath("$.history[1].actor").value("SYSTEM"));
        getAs(token, "/api/orders/" + fresh).andExpect(jsonPath("$.status").value("PENDING_PAYMENT"));
        assertThat(intQuery("select reserved from inventory where product_id = ?", pid)).isEqualTo(1);
        assertThat(expiryJob.sweepNow()).isZero();
    }
}
