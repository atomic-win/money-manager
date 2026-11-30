package users

import (
	"log/slog"
	"net/http"

	"github.com/atomic-win/money-manager/apps/backend/apis/middleware"
	"github.com/gin-gonic/gin"
)

func Me(c *gin.Context) {
	profile, ok := middleware.Profile(c)
	if !ok {
		slog.Error("Authenticated profile missing from request context")
		c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "Authentication middleware is not configured correctly."})
		return
	}
	c.JSON(http.StatusOK, profile)
}
