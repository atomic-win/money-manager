package users

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/atomic-win/money-manager/apps/backend/apis"
	"github.com/atomic-win/money-manager/apps/backend/apis/middleware"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

func Me(store core.UserStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		claims, ok := middleware.Claims(c)
		if !ok {
			slog.Error("Verified claims missing from request context")
			c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "Authentication middleware is not configured correctly."})

			return
		}

		ctx := c.Request.Context()
		userID := apis.UserID(c)

		user, err := store.Get(ctx, userID)
		if errors.Is(err, core.ErrUserNotFound) {
			email, _ := claims["email"].(string)
			name, _ := claims["name"].(string)

			user, err = store.Create(ctx, email, name)
			if errors.Is(err, core.ErrUserAlreadyExists) {
				user, err = store.Get(ctx, userID)
			}
		}

		if err != nil {
			slog.Error("Could not load user profile", "error", err)
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": "User profile is temporarily unavailable."})

			return
		}

		c.JSON(http.StatusOK, user)
	}
}
