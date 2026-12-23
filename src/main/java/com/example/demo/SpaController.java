package com.example.demo;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/** Client-side routes of the React app: serve index.html so a browser refresh on /rooms works. */
@Controller
public class SpaController {
    @GetMapping({"/login", "/rooms", "/reservations", "/assistant", "/system"})
    public String spa() {
        return "forward:/index.html";
    }
}
