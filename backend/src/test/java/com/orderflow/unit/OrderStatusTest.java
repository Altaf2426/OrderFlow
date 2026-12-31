package com.orderflow.unit;

import com.orderflow.order.OrderStatus;
import org.junit.jupiter.api.Test;

import static com.orderflow.order.OrderStatus.*;
import static org.assertj.core.api.Assertions.assertThat;

class OrderStatusTest {
    @Test
    void adminTransitionsFollowTheStateMachine() {
        assertThat(PAID.canAdminTransitionTo(SHIPPED)).isTrue();
        assertThat(SHIPPED.canAdminTransitionTo(DELIVERED)).isTrue();
        assertThat(PENDING_PAYMENT.canAdminTransitionTo(CANCELLED)).isTrue();
        assertThat(PAID.canAdminTransitionTo(CANCELLED)).isTrue();
    }

    @Test
    void forbiddenTransitionsAreRejected() {
        assertThat(PENDING_PAYMENT.canAdminTransitionTo(PAID)).isFalse();     // only the payment flow may mark PAID
        assertThat(PAID.canAdminTransitionTo(DELIVERED)).isFalse();           // cannot skip SHIPPED
        assertThat(SHIPPED.canAdminTransitionTo(CANCELLED)).isFalse();
        for (OrderStatus target : OrderStatus.values()) {
            assertThat(DELIVERED.canAdminTransitionTo(target)).isFalse();
            assertThat(CANCELLED.canAdminTransitionTo(target)).isFalse();
        }
    }

    @Test
    void customerCapabilitiesDerivedFromStatus() {
        assertThat(PENDING_PAYMENT.isPayable()).isTrue();
        assertThat(PAYMENT_FAILED.isPayable()).isTrue();
        assertThat(PAID.isPayable()).isFalse();
        assertThat(PAID.isCancellable()).isTrue();
        assertThat(SHIPPED.isCancellable()).isFalse();
    }
}
