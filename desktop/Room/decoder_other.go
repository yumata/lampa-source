//go:build !windows

package main

import "os/exec"

func hideDecoder(cmd *exec.Cmd) {}
