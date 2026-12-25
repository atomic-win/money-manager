package middleware

import (
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"

	"github.com/gin-gonic/gin"
)

func CORS(origins []string) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Writer.Header().Add("Vary", "Origin")

		origin := c.GetHeader("Origin")
		if origin != "" && origin != "https://"+c.Request.Host {
			if !slices.Contains(origins, origin) {
				c.AbortWithStatusJSON(http.StatusForbidden, gin.H{"error": "This origin is not allowed."})
				return
			}

			c.Header("Access-Control-Allow-Origin", origin)
			c.Header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
			c.Header("Access-Control-Allow-Headers", "Authorization, Content-Type")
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
