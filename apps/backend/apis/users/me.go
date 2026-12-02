package users

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/atomic-win/money-manager/apps/backend/apis/middleware"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

func Me(store core.UserStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		profile, ok := middleware.Profile(c)
		if !ok {
			slog.Error("Authenticated profile missing from request context")
			c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "Authentication middleware is not configured correctly."})
			return
		}

		ctx := c.Request.Context()
		user, err := store.Get(ctx, profile.UID)
		if errors.Is(err, core.ErrUserNotFound) {
			user, err = store.Create(ctx, profile)
			if errors.Is(err, core.ErrUserAlreadyExists) {
				user, err = store.Get(ctx, profile.UID)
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
