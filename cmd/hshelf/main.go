package main

import (
	"errors"
	"flag"
	"log"
	"net"
	"net/http"
	"os"
	"time"

	"github.com/yuanying/hshelf/internal/config"
	"github.com/yuanying/hshelf/internal/reading"
	"github.com/yuanying/hshelf/web"
)

func main() {
	cfg, err := config.Parse(os.Args[1:], os.Getenv, os.Stderr)
	if errors.Is(err, flag.ErrHelp) {
		return
	}
	if err != nil {
		log.Fatal(err)
	}
	state, err := reading.Open(cfg.Data)
	if err != nil {
		log.Fatalf("open reading database: %v", err)
	}
	listener, err := net.Listen("tcp", cfg.Listen)
	if err != nil {
		log.Fatal(err)
	}
	server := &http.Server{
		Handler:           newHandler(web.Dist, cfg.Roots, state),
		ReadHeaderTimeout: 5 * time.Second,
	}
	log.Printf("hshelf listening on %s", listener.Addr())
	err = server.Serve(listener)
	state.Close()
	log.Fatal(err)
}
