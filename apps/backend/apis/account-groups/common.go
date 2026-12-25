package accountgroups

import (
	"errors"
	"log/slog"
	"net/http"

	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

func ValidateAccountGroupID(c *gin.Context) {
	raw := c.Param("accountGroupId")

	id, err := uuid.Parse(raw)
	if err != nil || id.Version() != 7 || id.Variant() != uuid.RFC4122 || id.String() != raw {
		c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "Invalid account group ID."})
	}
}

func fail(c *gin.Context, err error) {
	switch {
	case errors.Is(err, core.ErrAccountGroupNotFound):
		c.JSON(http.StatusNotFound, gin.H{"error": "Account group not found."})
	case errors.Is(err, core.ErrAccountGroupNameTaken):
		c.JSON(http.StatusConflict, gin.H{"error": "Account group name already exists."})
	case errors.Is(err, core.ErrAccountGroupOrderTaken):
		c.JSON(http.StatusConflict, gin.H{"error": "Account group order already exists."})
	default:
		slog.Error("Account group operation failed", "error", err)
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": "Account groups are temporarily unavailable."})
	}
}
