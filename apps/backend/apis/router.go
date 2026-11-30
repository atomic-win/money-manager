package apis

import (
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"

	"github.com/atomic-win/money-manager/apps/backend/apis/users"
	"github.com/atomic-win/money-manager/apps/backend/core"
	"github.com/gin-gonic/gin"
)

func NewRouter(verifier core.TokenVerifier, origins []string) *gin.Engine {
	router := gin.New()
	router.HandleMethodNotAllowed = true
	router.RedirectTrailingSlash = false
	router.Use(gin.Recovery(), cors(origins))
	health := func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	}
	me := users.Me(verifier)
	router.GET("/healthz", health)
	router.HEAD("/healthz", health)
	router.GET("/api/me", me)
	router.HEAD("/api/me", me)
	return router
}

func cors(origins []string) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Writer.Header().Add("Vary", "Origin")
		origin := c.GetHeader("Origin")
		if origin != "" {
			if !slices.Contains(origins, origin) {
				c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "This origin is not allowed."})
				return
			}
			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Access-Control-Allow-Methods", "GET, OPTIONS")
			c.Header("Access-Control-Allow-Headers", "Authorization")
		}
		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}
		c.Next()
	}
}

func ParseOrigins(value string) ([]string, error) {
	if strings.TrimSpace(value) == "" {
		return nil, fmt.Errorf("ALLOWED_ORIGINS must contain at least one web origin")
	}
	var origins []string
	for raw := range strings.SplitSeq(value, ",") {
		origin := strings.TrimSpace(raw)
		parsed, err := url.Parse(origin)
		if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" ||
			parsed.User != nil || parsed.Path != "" || parsed.RawQuery != "" || parsed.Fragment != "" || strings.Contains(origin, "*") {
			return nil, fmt.Errorf("invalid ALLOWED_ORIGINS entry %q: use an exact http(s) origin without a path or wildcard", origin)
		}
		origins = append(origins, origin)
	}
	return origins, nil
}
