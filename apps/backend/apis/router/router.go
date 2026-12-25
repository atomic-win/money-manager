package router

import (
	"net/http"

	"github.com/atomic-win/money-manager/apps/backend/apis/account-groups"
	"github.com/atomic-win/money-manager/apps/backend/apis/middleware"
	"github.com/atomic-win/money-manager/apps/backend/apis/users"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

func New(verifier core.TokenVerifier, userStore core.UserStore, accountGroupStore core.AccountGroupStore, origins []string) *gin.Engine {
	router := gin.New()
	router.HandleMethodNotAllowed = true
	router.RedirectTrailingSlash = false
	router.Use(gin.Recovery(), middleware.CORS(origins))

	health := func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	}
	router.GET("/api/healthz", health)
	router.HEAD("/api/healthz", health)

	api := router.Group("/api", middleware.Auth(verifier))
	api.GET("/users/me", users.Me(userStore))
	api.PATCH("/users/me", users.UpdatePreferences(userStore))

	api.GET("/account-groups", accountgroups.List(accountGroupStore))
	api.POST("/account-groups", accountgroups.Create(accountGroupStore))
	api.GET("/account-groups/:accountGroupId", accountgroups.ValidateAccountGroupID, accountgroups.Get(accountGroupStore))
	api.PATCH("/account-groups/:accountGroupId", accountgroups.ValidateAccountGroupID, accountgroups.Update(accountGroupStore))
	api.DELETE("/account-groups/:accountGroupId", accountgroups.ValidateAccountGroupID, accountgroups.Delete(accountGroupStore))

	return router
}
