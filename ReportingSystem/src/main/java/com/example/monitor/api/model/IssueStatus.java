package com.example.monitor.api.model;

/** State of one component of one unit. */
public enum IssueStatus {
    /** Nothing wrong, not enough data yet, or marked OK and nothing new since. */
    OK,
    /** Something is wrong with the component. */
    PROBLEM
}
