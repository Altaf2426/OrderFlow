package com.orderflow.user;

import com.orderflow.common.ApiException;
import com.orderflow.security.AuthUser;
import com.orderflow.security.JwtService;
import com.orderflow.user.AuthDtos.AuthResponse;
import com.orderflow.user.AuthDtos.LoginRequest;
import com.orderflow.user.AuthDtos.RegisterRequest;
import com.orderflow.user.AuthDtos.UserResponse;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final JwtService jwt;

    public AuthService(UserRepository users, PasswordEncoder encoder, JwtService jwt) {
        this.users = users;
        this.encoder = encoder;
        this.jwt = jwt;
    }

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        String email = req.email().trim().toLowerCase();
        if (users.existsByEmail(email)) {
            throw ApiException.conflict("EMAIL_TAKEN", "An account with this email already exists.");
        }
        // Public registration can only ever create CUSTOMER accounts.
        User user = users.save(new User(email, encoder.encode(req.password()), req.fullName().trim(), Role.CUSTOMER));
        return respond(user);
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest req) {
        User user = users.findByEmail(req.email().trim().toLowerCase())
                .orElseThrow(() -> new BadCredentialsException("bad credentials"));
        if (!encoder.matches(req.password(), user.getPasswordHash())) {
            throw new BadCredentialsException("bad credentials");
        }
        return respond(user);
    }

    @Transactional(readOnly = true)
    public UserResponse me(AuthUser principal) {
        return users.findById(principal.id()).map(UserResponse::from)
                .orElseThrow(() -> new ApiException(org.springframework.http.HttpStatus.UNAUTHORIZED,
                        "UNAUTHORIZED", "Account no longer exists."));
    }

    private AuthResponse respond(User user) {
        return new AuthResponse(jwt.generate(user), "Bearer", jwt.expiresInSeconds(), UserResponse.from(user));
    }
}
