package accountgroups

import (
	"net/http"

	"github.com/atomic-win/money-manager/apps/backend/apis"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

func Get(store core.AccountGroupStore) gin.HandlerFunc {
	return func(c *gin.Context) {
		accountGroup, err := store.Get(c.Request.Context(), apis.UserID(c), core.AccountGroupID(c.Param("accountGroupId")))
		if err != nil {
			fail(c, err)
			return
		}

		c.JSON(http.StatusOK, accountGroup)
	}
}
