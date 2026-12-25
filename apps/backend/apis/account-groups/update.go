package accountgroups

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"

	"github.com/atomic-win/money-manager/apps/backend/apis"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
	"github.com/shopspring/decimal"
)

type updateAccountGroupRequest struct {
	Name  *string          `json:"name"`
	Order *decimal.Decimal `json:"order"`
}

func Update(store core.AccountGroupStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		decoder := json.NewDecoder(c.Request.Body)
		decoder.DisallowUnknownFields()

		var body updateAccountGroupRequest

		if decoder.Decode(&body) != nil || decoder.Decode(&struct{}{}) != io.EOF {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Provide a nonempty name and/or an order from 0 to 1."})
			return
		}

		name, order := body.Name, body.Order
		if order != nil {
			// Bound exponent expansion before comparison and plain-string storage.
			const maxExponent = 1 << 20

			if order.Exponent() < -maxExponent || order.Exponent() > maxExponent ||
				order.IsNegative() || order.GreaterThan(decimal.NewFromInt(1)) {
				c.JSON(http.StatusBadRequest, gin.H{"error": "Order must be a decimal between 0 and 1."})
				return
			}
		}

		if name != nil {
			*name = strings.TrimSpace(*name)
		}

		if (name == nil && order == nil) || (name != nil && *name == "") {
			c.JSON(http.StatusBadRequest, gin.H{"error": "Provide a nonempty name and/or an order from 0 to 1."})
			return
		}

		if err := store.Update(c.Request.Context(), apis.UserID(c), core.AccountGroupID(c.Param("accountGroupId")), name, order); err != nil {
			fail(c, err)
			return
		}

		c.Status(http.StatusNoContent)
	}
}
