package com.orderflow.it;

import com.orderflow.support.AbstractIntegrationTest;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AuthIntegrationTest extends AbstractIntegrationTest {

    @Test
    void registerLoginAndMe() throws Exception {
        call(post("/api/auth/register"), null, Map.of("email", "New@Example.com", "password", "Passw0rd!x", "fullName", "New User"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.user.email").value("new@example.com"))
                .andExpect(jsonPath("$.user.role").value("CUSTOMER"));

        String token = read(call(post("/api/auth/login"), null, Map.of("email", "new@example.com", "password", "Passw0rd!x")))
                .get("accessToken").asText();
        getAs(token, "/api/auth/me").andExpect(status().isOk()).andExpect(jsonPath("$.fullName").value("New User"));
    }

    @Test
    void duplicateEmailIsRejected() throws Exception {
        register("dup@example.com");
        call(post("/api/auth/register"), null, Map.of("email", "dup@example.com", "password", "Passw0rd!x", "fullName", "X"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("EMAIL_TAKEN"));
    }

    @Test
    void registrationValidationReturnsFieldErrors() throws Exception {
        call(post("/api/auth/register"), null, Map.of("email", "not-an-email", "password", "short", "fullName", ""))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.fieldErrors", hasSize(4)));   // email, password (size + pattern), fullName
    }

    @Test
    void wrongPasswordGives401WithoutRevealingWhichPartWasWrong() throws Exception {
        register("who@example.com");
        call(post("/api/auth/login"), null, Map.of("email", "who@example.com", "password", "wrong"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
        call(post("/api/auth/login"), null, Map.of("email", "ghost@example.com", "password", "wrong"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("INVALID_CREDENTIALS"));
    }

    @Test
    void protectedEndpointsRequireAuthAndAdminEndpointsRequireAdminRole() throws Exception {
        getAs(null, "/api/cart").andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        getAs("garbage.token.value", "/api/cart").andExpect(status().isUnauthorized());
        String customer = register("c@example.com");
        getAs(customer, "/api/admin/stats").andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("FORBIDDEN"));
        getAs(adminToken(), "/api/admin/stats").andExpect(status().isOk());
        mvc.perform(get("/api/products")).andExpect(status().isOk());     // catalogue is public
    }
}
