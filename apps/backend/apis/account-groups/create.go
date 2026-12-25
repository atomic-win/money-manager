package accountgroups

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/atomic-win/money-manager/apps/backend/apis"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

type createAccountGroupRequest struct {
	Name string `json:"name"`
}

func Create(store core.AccountGroupStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		decoder := json.NewDecoder(c.Request.Body)
		decoder.DisallowUnknownFields()

		var body createAccountGroupRequest

		if decoder.Decode(&body) != nil || decoder.Decode(&struct{}{}) != io.EOF || strings.TrimSpace(body.Name) == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Provide only a nonempty group name."})
			return
		}

		accountGroup, err := store.Create(c.Request.Context(), apis.UserID(c), strings.TrimSpace(body.Name))
		if err != nil {
			fail(c, err)
			return
		}

		c.JSON(http.StatusCreated, accountGroup)
	}
}
