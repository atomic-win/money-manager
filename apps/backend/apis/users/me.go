package users

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"

	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

func Me(verifier core.TokenVerifier) gin.HandlerFunc {
	return func(c *gin.Context) {
		parts := strings.Fields(c.GetHeader("Authorization"))
		if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
			c.Header("WWW-Authenticate", "Bearer")
			c.JSON(http.StatusUnauthorized, gin.H{"error": "A Firebase ID token is required."})
			return
		}
		profile, err := verifier.VerifyIDToken(c.Request.Context(), parts[1])
		if err != nil {
			if errors.Is(err, core.ErrAuthUnavailable) {
				slog.Error("Could not fetch Firebase verification certificates", "error", err)
				c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Authentication is temporarily unavailable."})
				return
			}
			slog.Warn("Firebase ID token verification failed")
			c.Header("WWW-Authenticate", "Bearer")
			c.JSON(http.StatusUnauthorized, gin.H{"error": "The Firebase ID token is invalid or expired."})
			return
		}
		c.JSON(http.StatusOK, profile)
	}
}
