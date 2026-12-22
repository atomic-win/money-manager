package apis

import (
	"net/http"

	"github.com/atomic-win/money-manager/apps/backend/apis/middleware"
	"github.com/atomic-win/money-manager/apps/backend/apis/users"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

func NewRouter(verifier core.TokenVerifier, store core.UserStore, origins []string) *gin.Engine {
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
	api.GET("/users/me", users.Me(store))
	api.PATCH("/users/me", users.UpdatePreferences(store))

	return router
}
