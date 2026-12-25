package apis

import (
	"github.com/atomic-win/money-manager/apps/backend/apis/middleware"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

func UserID(c *gin.Context) core.UserID {
	claims, _ := middleware.Claims(c)
	id, _ := claims["userId"].(string)

	return core.UserID(id)
}
