<template>
  <div id="app-bar">
    <v-app-bar app color="primary" dark>
      <v-toolbar-title>Task Manager</v-toolbar-title>
      <v-spacer></v-spacer>

      <v-chip v-if="user.demo" class="mr-2" color="white" variant="outlined" size="small">
        Demo
      </v-chip>

      <v-btn v-if="loggedIn" icon @click.stop="drawer = !drawer" aria-label="Open menu">
        <v-icon>mdi-menu</v-icon>
      </v-btn>
    </v-app-bar>

    <v-navigation-drawer v-model="drawer" absolute temporary location="right">
      <v-list-item :prepend-avatar="user.PhotoURL || undefined">
        <v-list-item-title>
          {{ user.userName || 'User' }}
        </v-list-item-title>
        <v-list-item-subtitle v-if="user.demo">
          Temporary demo account
        </v-list-item-subtitle>
      </v-list-item>

      <v-divider></v-divider>

      <v-list density="compact">
        <v-list-item link @click="logout">
          <template #prepend>
            <v-icon>mdi-logout-variant</v-icon>
          </template>
          <v-list-item-title>Log Out</v-list-item-title>
        </v-list-item>
      </v-list>
    </v-navigation-drawer>
  </div>
</template>

<script>
import { apiUrl } from '@/config'

export default {
  name: 'AppBar',
  emits: ['logged-out'],
  props: {
    user: {
      type: Object,
      default: () => ({})
    }
  },
  data: () => ({
    drawer: false
  }),
  computed: {
    loggedIn () {
      return Boolean(this.user && this.user.id)
    }
  },
  methods: {
    async logout () {
      this.drawer = false
      try {
        // POST, so other websites can't log users out with a simple link.
        await fetch(apiUrl('/api/v1/auth/logout'), {
          method: 'POST',
          credentials: 'include'
        })
      } catch (error) {
        console.error('Logout failed:', error)
      }
      this.$emit('logged-out')
    }
  }
}
</script>
