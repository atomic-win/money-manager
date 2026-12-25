package middleware

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

const claimsKey = "money-manager.auth.claims"

func Auth(verifier core.TokenVerifier) gin.HandlerFunc {
	return func(c *gin.Context) {
		parts := strings.Fields(c.GetHeader("Authorization"))
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
			c.Header("WWW-Authenticate", "Bearer")
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "A Firebase ID token is required."})

			return
		}

		ctx, claims, err := verifier.VerifyIDToken(c.Request.Context(), parts[1])
		if err != nil {
			if errors.Is(err, core.ErrAuthUnavailable) {
				slog.Error("Could not fetch Firebase verification certificates", "error", err)
				c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": "Authentication is temporarily unavailable."})

				return
			}

			slog.Warn("Firebase ID token verification failed")
			c.Header("WWW-Authenticate", "Bearer")
			c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"error": "The Firebase ID token is invalid or expired."})

			return
		}

		c.Request = c.Request.WithContext(ctx)
		c.Set(claimsKey, claims)
		c.Next()
	}
}

func Claims(c *gin.Context) (map[string]any, bool) {
	value, _ := c.Get(claimsKey)
	claims, ok := value.(map[string]any)

	return claims, ok
}
