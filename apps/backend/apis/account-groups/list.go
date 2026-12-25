package accountgroups

import (
	"net/http"

	"github.com/atomic-win/money-manager/apps/backend/apis"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

func List(store core.AccountGroupStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		accountGroups, err := store.List(c.Request.Context(), apis.UserID(c))
		if err != nil {
			fail(c, err)
			return
		}

		c.JSON(http.StatusOK, accountGroups)
	}
}
