# Caddy with the rate limit module (deploy/Caddyfile, rate_limit), which the stock image lacks.
# Built by docker-compose.prod.yml; same Caddy version as before, module pinned to a commit.
FROM caddy:2.10.2-builder-alpine AS build
RUN xcaddy build --with github.com/mholt/caddy-ratelimit@5625512f24f6f59d6f64fb3aafe5eecff0b286db

FROM caddy:2.10.2-alpine
COPY --from=build /usr/bin/caddy /usr/bin/caddy
