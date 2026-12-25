package users

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"

	"github.com/atomic-win/money-manager/apps/backend/apis"
	"github.com/atomic-win/money-manager/apps/backend/apis/middleware"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

type updatePreferencesRequest struct {
	PreferredCurrency core.Currency `json:"preferredCurrency,omitempty"`
	PreferredLocale   core.Locale   `json:"preferredLocale,omitempty"`
}

func UpdatePreferences(store core.UserStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		if _, ok := middleware.Claims(c); !ok {
			slog.Error("Verified claims missing from request context")
			c.AbortWithStatusJSON(http.StatusInternalServerError, gin.H{"error": "Authentication middleware is not configured correctly."})

			return
		}

		decoder := json.NewDecoder(c.Request.Body)
		decoder.DisallowUnknownFields()

		var preferences *updatePreferencesRequest

		if err := decoder.Decode(&preferences); err != nil {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "Invalid preference update. Use preferredCurrency (USD or INR) and/or preferredLocale (en-US or en-IN)."})
			return
		}

		if err := decoder.Decode(&struct{}{}); err != io.EOF {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "The request body must contain a single JSON object."})
			return
		}

		if preferences == nil || (preferences.PreferredCurrency == "" && preferences.PreferredLocale == "") {
			c.AbortWithStatusJSON(http.StatusBadRequest, gin.H{"error": "Provide preferredCurrency or preferredLocale."})
			return
		}

		if err := store.UpdatePreferences(c.Request.Context(), apis.UserID(c), preferences.PreferredCurrency, preferences.PreferredLocale); err != nil {
			if errors.Is(err, core.ErrUserNotFound) {
				c.AbortWithStatusJSON(http.StatusNotFound, gin.H{"error": "User profile not found."})
				return
			}

			slog.Error("Could not update user preferences", "error", err)
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, gin.H{"error": "User profile is temporarily unavailable."})

			return
		}

		c.Status(http.StatusNoContent)
	}
}
