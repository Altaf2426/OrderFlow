package com.orderflow.it;

import com.orderflow.support.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

import static org.assertj.core.api.Assertions.assertThat;

class CheckoutConcurrencyTest extends AbstractIntegrationTest {

    @Test
    void eightBuyersRaceForThreeUnits_exactlyThreeWinAndNothingIsOversold() throws Exception {
        long pid = createProduct("HOT-1", "10.00", 3);
        int buyers = 8;
        List<String> tokens = new ArrayList<>();
        for (int i = 0; i < buyers; i++) {
            String token = register("racer" + i + "@example.com");
            addToCart(token, pid, 1);
            tokens.add(token);
        }

        List<Integer> statuses = runConcurrently(tokens.stream()
                .map(t -> (Callable<Integer>) () -> checkout(t, "race-" + UUID.randomUUID()).andReturn().getResponse().getStatus())
                .toList());

        assertThat(statuses.stream().filter(s -> s == 201).count()).isEqualTo(3);
        assertThat(statuses.stream().filter(s -> s == 409).count()).isEqualTo(5);
        assertThat(intQuery("select reserved from inventory where product_id = ?", pid)).isEqualTo(3);
        assertThat(intQuery("select count(*) from orders")).isEqualTo(3);
    }

    @Test
    void sixSimultaneousRequestsWithTheSameKeyCreateExactlyOneOrder() throws Exception {
        long pid = createProduct("DUP-1", "10.00", 10);
        String token = register("doubleclick@example.com");
        addToCart(token, pid, 2);

        List<Integer> statuses = runConcurrently(java.util.Collections.nCopies(6,
                (Callable<Integer>) () -> checkout(token, "double-click-key").andReturn().getResponse().getStatus()));

        assertThat(statuses.stream().filter(s -> s == 201).count()).isEqualTo(1);     // the winner
        assertThat(statuses.stream().filter(s -> s == 200).count()).isEqualTo(5);     // replays of the same order
        assertThat(intQuery("select count(*) from orders")).isEqualTo(1);
        assertThat(intQuery("select reserved from inventory where product_id = ?", pid)).isEqualTo(2);
    }

    @Test
    void doubleClickOnPayChargesOnlyOnce() throws Exception {
        long pid = createProduct("PAY-1", "10.00", 10);
        String token = register("payer@example.com");
        long orderId = placeOrder(token, pid, 1);

        List<Integer> statuses = runConcurrently(java.util.Collections.nCopies(5,
                (Callable<Integer>) () -> pay(token, orderId, "APPROVE").andReturn().getResponse().getStatus()));

        assertThat(statuses.stream().filter(s -> s == 200).count()).isEqualTo(1);
        assertThat(statuses.stream().filter(s -> s == 409).count()).isEqualTo(4);
        assertThat(intQuery("select count(*) from payments where order_id = ?", orderId)).isEqualTo(1);
        assertThat(intQuery("select on_hand from inventory where product_id = ?", pid)).isEqualTo(9);   // deducted once
    }

    private List<Integer> runConcurrently(List<Callable<Integer>> tasks) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(tasks.size());
        CountDownLatch go = new CountDownLatch(1);
        try {
            List<Future<Integer>> futures = new ArrayList<>();
            for (Callable<Integer> task : tasks) {
                futures.add(pool.submit(() -> { go.await(); return task.call(); }));
            }
            go.countDown();
            List<Integer> results = new ArrayList<>();
            for (Future<Integer> f : futures) results.add(f.get());
            return results;
        } finally {
            pool.shutdownNow();
        }
    }
}
