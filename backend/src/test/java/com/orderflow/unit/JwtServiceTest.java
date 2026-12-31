package com.orderflow.unit;

import com.orderflow.config.AppProperties;
import com.orderflow.security.AuthUser;
import com.orderflow.security.JwtService;
import com.orderflow.user.Role;
import com.orderflow.user.User;
import io.jsonwebtoken.JwtException;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class JwtServiceTest {
    private static final String SECRET = "unit-test-secret-unit-test-secret-1234";

    private JwtService service(long minutes) {
        return new JwtService(new AppProperties(new AppProperties.Jwt(SECRET, minutes), null, null, null, null, null));
    }

    private User user() {
        User u = new User("a@b.io", "hash", "A B", Role.ADMIN);
        ReflectionTestUtils.setField(u, "id", 7L);
        return u;
    }

    @Test
    void roundTripPreservesIdentityAndRole() {
        JwtService jwt = service(60);
        AuthUser parsed = jwt.parse(jwt.generate(user()));
        assertThat(parsed.id()).isEqualTo(7L);
        assertThat(parsed.email()).isEqualTo("a@b.io");
        assertThat(parsed.role()).isEqualTo(Role.ADMIN);
    }

    @Test
    void tamperedTokenIsRejected() {
        JwtService jwt = service(60);
        String token = jwt.generate(user());
        String tampered = token.substring(0, token.length() - 2) + (token.endsWith("AA") ? "BB" : "AA");
        assertThatThrownBy(() -> jwt.parse(tampered)).isInstanceOf(JwtException.class);
    }

    @Test
    void expiredTokenIsRejected() {
        JwtService jwt = service(-1);
        assertThatThrownBy(() -> jwt.parse(jwt.generate(user()))).isInstanceOf(JwtException.class);
    }

    @Test
    void shortSecretFailsFast() {
        assertThatThrownBy(() -> new JwtService(new AppProperties(new AppProperties.Jwt("short", 60), null, null, null, null, null)))
                .isInstanceOf(IllegalStateException.class);
    }
}
